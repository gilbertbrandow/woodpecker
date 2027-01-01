import copy
import json
import random
from datetime import UTC, datetime
from typing import Any

import sqlalchemy as sa

from app.exceptions import ConflictError, ForbiddenError, NotFoundError, ValidationError
from app.extensions import db
from app.models.schedule import Schedule
from app.models.subset import Subset, SubsetTrainingItem
from app.models.training_item import TRAINING_ITEM_SOURCE_VALUES, TrainingItem
from app.models.user import User
from app.services.training_item_content import (
    _ply_from_fen,
    get_content_batch,
    lichess_analysis_url,
)
from app.services.user_ref import user_ref, user_ref_from_row
from app.table_contract import (
    SqlQuery,
    TableContract,
    TableQuery,
    date_filter,
    entity,
    multi,
    range_filter,
    sql_column,
    sql_search,
    sql_sort,
    sql_status,
)

DEFAULT_RATING_MIN = 0
DEFAULT_RATING_MAX = 9999
RATING_BUCKET_SIZE = 50
THEME_WEIGHT_EXCLUDED = 0.0
THEME_WEIGHT_REQUIRED = 4.0
PAGE_SIZE = 25
VALID_SORT_COLUMNS: dict[str, str] = {
    "rating": "lt.rating",
    "popularity": "lt.popularity",
    "nb_plays": "lt.nb_plays",
}
DEFAULT_SUBSET_CONFIG: dict[str, object] = {
    "sources": [
        {
            "source": "LICHESS_TACTIC",
            "percentage": 100,
            "config": {"rating": {"min": 1800, "max": 2600, "mean": 2200, "sigma": 100}},
        }
    ]
}


def subset_status(subset: Subset) -> str:
    if subset.locked_at is not None:
        return "locked"
    count = db.session.scalar(
        sa.select(sa.func.count()).where(SubsetTrainingItem.subset_id == subset.id)
    ) or 0
    return "filled" if count > 0 else "draft"


def subset_to_dict(subset: Subset, owner: User | None = None) -> dict[str, object]:
    d: dict[str, object] = {
        "id": subset.id,
        "name": subset.name,
        "status": subset_status(subset),
        "puzzleCount": subset.locked_puzzle_count if subset.locked_puzzle_count is not None else subset.puzzle_count,
        "config": subset.config,
        "createdAt": subset.created_at.isoformat(),
        "lockedAt": subset.locked_at.isoformat() if subset.locked_at else None,
    }
    if owner is not None:
        d["ownedBy"] = user_ref(owner)
    return d


def _validate_config(config: dict[str, object]) -> None:
    sources = config.get("sources") or []
    subset_refs = config.get("subsetRefs") or []
    exclude_subsets = config.get("excludeSubsets") or []

    if not isinstance(sources, list):
        raise ValidationError("Invalid sources", "Sources must be a list.")
    if not isinstance(subset_refs, list):
        raise ValidationError("Invalid subsetRefs", "SubsetRefs must be a list.")
    if not isinstance(exclude_subsets, list):
        raise ValidationError("Invalid excludeSubsets", "ExcludedSubsets must be a list.")

    if not sources and not subset_refs:
        raise ValidationError("Sources required", "At least one source or subset reference must be configured.")

    total_pct = 0

    for entry in sources:
        if not isinstance(entry, dict):
            raise ValidationError("Invalid source", "Each source entry must be a valid object.")
        source = entry.get("source")
        if source not in TRAINING_ITEM_SOURCE_VALUES:
            raise ValidationError("Unknown source type", "The specified source type is not supported.")
        pct = entry.get("percentage")
        if not isinstance(pct, int) or pct < 1:
            raise ValidationError("Invalid percentage", "Each source percentage must be a whole number of at least 1.")
        total_pct += pct

    ref_ids: list[int] = []
    for entry in subset_refs:
        if not isinstance(entry, dict):
            raise ValidationError("Invalid subset reference", "Each subset reference must be a valid object.")
        sid_raw = entry.get("subsetId")
        if not isinstance(sid_raw, int):
            raise ValidationError("Invalid subset reference", "Each subset reference must have a valid integer subsetId.")
        pct = entry.get("percentage")
        if not isinstance(pct, int) or pct < 1:
            raise ValidationError("Invalid percentage", "Each subset reference percentage must be a whole number of at least 1.")
        total_pct += pct
        excl_srcs = entry.get("excludeSources")
        if excl_srcs is not None:
            if not isinstance(excl_srcs, list):
                raise ValidationError("Invalid excludeSources", "excludeSources must be a list of source type strings.")
            for s in excl_srcs:
                if s not in TRAINING_ITEM_SOURCE_VALUES:
                    raise ValidationError("Unknown source type in excludeSources", f"'{s}' is not a valid source type.")
        ref_ids.append(sid_raw)

    if total_pct != 100:
        raise ValidationError("Invalid percentages", f"Source percentages must sum to 100, but they sum to {total_pct}.")

    exclude_ids: list[int] = []
    for eid in exclude_subsets:
        if not isinstance(eid, int):
            raise ValidationError("Invalid excludeSubsets", "Each entry in excludeSubsets must be an integer subset ID.")
        exclude_ids.append(eid)

    overlap = set(ref_ids) & set(exclude_ids)
    if overlap:
        raise ValidationError(
            "Contradictory configuration",
            "The same subset cannot appear in both subsetRefs and excludeSubsets.",
        )

    all_ids_to_check = list(set(ref_ids + exclude_ids))
    if all_ids_to_check:
        locked_ids = {
            row.id
            for row in db.session.execute(
                sa.text("SELECT id FROM subsets WHERE id = ANY(:ids) AND locked_at IS NOT NULL"),
                {"ids": all_ids_to_check},
            ).all()
        }
        for sid in ref_ids:
            if sid not in locked_ids:
                raise ValidationError(
                    "Invalid subset reference",
                    f"Subset {sid} does not exist or is not locked.",
                )
        for sid in exclude_ids:
            if sid not in locked_ids:
                raise ValidationError(
                    "Invalid excluded subset",
                    f"Subset {sid} does not exist or is not locked.",
                )


def _distribute_counts(sources: list[dict], total: int) -> list[int]:
    """Largest-remainder distribution so counts sum exactly to total."""
    exact = [total * s["percentage"] / 100 for s in sources]
    floored = [int(v) for v in exact]
    remainder = total - sum(floored)
    fractions = sorted(
        range(len(sources)), key=lambda i: exact[i] - floored[i], reverse=True
    )
    for i in fractions[:remainder]:
        floored[i] += 1
    return floored


def _sample_lichess_tactics(
    config: dict[str, object],
    subset_id: int,
    count: int,
    exclude_ti_ids: list[int] | None = None,
) -> list[int]:
    rating_cfg = config.get("rating") or {}
    if not isinstance(rating_cfg, dict):
        rating_cfg = {}
    rating_min = int(rating_cfg.get("min", DEFAULT_RATING_MIN))  # type: ignore[arg-type]
    rating_max = int(rating_cfg.get("max", DEFAULT_RATING_MAX))  # type: ignore[arg-type]
    mu_raw = rating_cfg.get("mean")
    sigma_raw = rating_cfg.get("sigma")
    mu: float | None = float(mu_raw) if mu_raw is not None else None  # type: ignore[arg-type]
    sigma: float | None = float(sigma_raw) if sigma_raw is not None else None  # type: ignore[arg-type]

    theme_weights_raw = config.get("themes") or {}
    theme_weights: dict[str, float] = (
        {str(k): float(v) for k, v in theme_weights_raw.items()}  # type: ignore[arg-type]
        if isinstance(theme_weights_raw, dict)
        else {}
    )
    theme_weights_json = json.dumps(theme_weights)
    excluded_themes = [name for name, w in theme_weights.items() if w <= THEME_WEIGHT_EXCLUDED]
    required_themes = [name for name, w in theme_weights.items() if w >= THEME_WEIGHT_REQUIRED]

    openings_cfg = config.get("openings") or {}
    opening_items: list[str] = []
    opening_strength = 0.0
    if isinstance(openings_cfg, dict):
        items_raw = openings_cfg.get("items", [])
        opening_items = list(items_raw) if isinstance(items_raw, list) else []  # type: ignore[arg-type]
        if opening_items:
            opening_strength = float(openings_cfg.get("strength", 0.0))  # type: ignore[arg-type]

    rows = db.session.execute(
        sa.text("""
            WITH RECURSIVE
            opening_descendants AS (
                SELECT id FROM openings WHERE name = ANY(:opening_keys)
                UNION ALL
                SELECT o.id FROM openings o
                JOIN opening_descendants d ON o.parent_id = d.id
            ),
            opening_matches AS (
                SELECT DISTINCT lichess_tactic_id
                FROM lichess_tactic_openings
                WHERE opening_id IN (SELECT id FROM opening_descendants)
            ),
            eligible AS (
                SELECT ti.id, p.rating
                FROM training_items ti
                JOIN lichess_tactics p ON p.training_item_id = ti.id
                WHERE p.rating BETWEEN :min_r AND :max_r
                  AND ti.id NOT IN (
                      SELECT training_item_id FROM subset_training_items
                      WHERE subset_id = :sid
                  )
                  AND (:excl_count = 0 OR ti.id != ALL(:excl_ids))
                  AND NOT EXISTS (
                      SELECT 1
                      FROM lichess_tactic_theme_links etl
                      JOIN lichess_tactic_themes et ON et.id = etl.lichess_tactic_theme_id
                      WHERE etl.lichess_tactic_id = p.id
                        AND et.name = ANY(:excluded_themes)
                  )
                  AND (
                      cardinality(CAST(:required_themes AS text[])) = 0
                      OR EXISTS (
                          SELECT 1
                          FROM lichess_tactic_theme_links rtl
                          JOIN lichess_tactic_themes rt ON rt.id = rtl.lichess_tactic_theme_id
                          WHERE rtl.lichess_tactic_id = p.id
                            AND rt.name = ANY(:required_themes)
                      )
                  )
            ),
            theme_scores AS (
                SELECT ltl.lichess_tactic_id,
                       SUM(COALESCE(CAST(:theme_weights AS jsonb)->>(t.name), '1')::float) AS score
                FROM lichess_tactic_theme_links ltl
                JOIN lichess_tactic_themes t ON t.id = ltl.lichess_tactic_theme_id
                JOIN lichess_tactics lt ON lt.id = ltl.lichess_tactic_id
                WHERE lt.training_item_id IN (SELECT id FROM eligible)
                GROUP BY ltl.lichess_tactic_id
            ),
            weighted AS (
                SELECT
                    e.id,
                    COALESCE(ts.score, 1.0)
                    * CASE
                        WHEN CAST(:mu AS float) IS NULL OR CAST(:sigma AS float) IS NULL THEN 1.0
                        ELSE exp(-0.5 * power((e.rating::float - CAST(:mu AS float)) / CAST(:sigma AS float), 2))
                      END
                    * CASE
                        WHEN :opening_strength = 0 THEN 1.0
                        WHEN e.id IN (SELECT lt.training_item_id FROM lichess_tactic_openings lto JOIN lichess_tactics lt ON lt.id = lto.lichess_tactic_id WHERE lto.lichess_tactic_id IN (SELECT lichess_tactic_id FROM opening_matches)) THEN 1.0
                        ELSE 1.0 - :opening_strength
                      END AS weight
                FROM eligible e
                LEFT JOIN lichess_tactics lt2 ON lt2.training_item_id = e.id
                LEFT JOIN theme_scores ts ON ts.lichess_tactic_id = lt2.id
            )
            SELECT id
            FROM weighted
            WHERE weight > 0
            ORDER BY ln(random()) / weight DESC
            LIMIT :count
        """),
        {
            "sid": subset_id,
            "min_r": rating_min,
            "max_r": rating_max,
            "mu": mu,
            "sigma": sigma,
            "theme_weights": theme_weights_json,
            "excluded_themes": excluded_themes,
            "required_themes": required_themes,
            "opening_keys": opening_items,
            "opening_strength": opening_strength,
            "count": count,
            "excl_ids": exclude_ti_ids or [],
            "excl_count": len(exclude_ti_ids) if exclude_ti_ids else 0,
        },
    ).all()

    return [row.id for row in rows]


def _sample_scraped_positionals(
    config: dict[str, object],
    subset_id: int,
    count: int,
    exclude_ti_ids: list[int] | None = None,
) -> list[int]:
    difficulties_raw = config.get("difficulty")
    difficulties: list[int] = (
        [int(d) for d in difficulties_raw]  # type: ignore[union-attr]
        if isinstance(difficulties_raw, list) and difficulties_raw
        else []
    )

    themes_raw = config.get("themes")
    theme_names: list[str] = (
        [str(t) for t in themes_raw]  # type: ignore[union-attr]
        if isinstance(themes_raw, list) and themes_raw
        else []
    )

    opening_cfg = config.get("opening") or {}
    opening_items: list[str] = []
    opening_strength = 0.0
    if isinstance(opening_cfg, dict):
        items_raw = opening_cfg.get("items", [])
        opening_items = list(items_raw) if isinstance(items_raw, list) else []  # type: ignore[arg-type]
        if opening_items:
            opening_strength = float(opening_cfg.get("strength", 0.0))  # type: ignore[arg-type]

    rows = db.session.execute(
        sa.text("""
            WITH RECURSIVE
            opening_descendants AS (
                SELECT id FROM openings WHERE name = ANY(:opening_keys)
                UNION ALL
                SELECT o.id FROM openings o
                JOIN opening_descendants d ON o.parent_id = d.id
            ),
            eligible AS (
                SELECT ti.id
                FROM training_items ti
                JOIN scraped_positional_puzzles spp ON spp.training_item_id = ti.id
                JOIN scraped_positional_difficulties spd ON spd.id = spp.difficulty_id
                WHERE (:difficulty_count = 0 OR spd.value = ANY(:difficulties))
                  AND ti.id NOT IN (
                      SELECT training_item_id FROM subset_training_items
                      WHERE subset_id = :sid
                  )
                  AND (:excl_count = 0 OR ti.id != ALL(:excl_ids))
            ),
            theme_filtered AS (
                SELECT e.id
                FROM eligible e
                WHERE (:theme_count = 0 OR EXISTS (
                    SELECT 1
                    FROM scraped_positional_puzzles spp2
                    JOIN scraped_positional_theme_links sptl ON sptl.positional_puzzle_id = spp2.id
                    JOIN scraped_positional_themes spt ON spt.id = sptl.positional_theme_id
                    WHERE spp2.training_item_id = e.id
                      AND spt.name = ANY(:theme_names)
                ))
            ),
            weighted AS (
                SELECT
                    tf.id,
                    CASE
                        WHEN :opening_strength = 0 THEN 1.0
                        WHEN EXISTS (
                            SELECT 1 FROM scraped_positional_puzzles spp3
                            WHERE spp3.training_item_id = tf.id
                              AND spp3.opening_id IN (SELECT id FROM opening_descendants)
                        ) THEN 1.0
                        ELSE 1.0 - :opening_strength
                    END AS weight
                FROM theme_filtered tf
            )
            SELECT id
            FROM weighted
            WHERE weight > 0
            ORDER BY ln(random()) / weight DESC
            LIMIT :count
        """),
        {
            "sid": subset_id,
            "difficulties": difficulties,
            "difficulty_count": len(difficulties),
            "theme_names": theme_names,
            "theme_count": len(theme_names),
            "opening_keys": opening_items,
            "opening_strength": opening_strength,
            "count": count,
            "excl_ids": exclude_ti_ids or [],
            "excl_count": len(exclude_ti_ids) if exclude_ti_ids else 0,
        },
    ).all()

    return [row.id for row in rows]


def _sample_decoys(
    config: dict[str, object],
    subset_id: int,
    count: int,
    exclude_ti_ids: list[int] | None = None,
) -> list[int]:
    opening_cfg = config.get("opening") or {}
    opening_items: list[str] = []
    opening_strength = 0.0
    if isinstance(opening_cfg, dict):
        items_raw = opening_cfg.get("items", [])
        opening_items = list(items_raw) if isinstance(items_raw, list) else []  # type: ignore[arg-type]
        if opening_items:
            opening_strength = float(opening_cfg.get("strength", 0.0))  # type: ignore[arg-type]

    counts_raw = config.get("acceptedMovesCounts")
    accepted_counts: list[int] = (
        [int(c) for c in counts_raw if isinstance(c, int)]
        if isinstance(counts_raw, list) and len(counts_raw) > 0
        else []
    )

    rows = db.session.execute(
        sa.text("""
            WITH RECURSIVE
            opening_descendants AS (
                SELECT id FROM openings WHERE name = ANY(:opening_keys)
                UNION ALL
                SELECT o.id FROM openings o
                JOIN opening_descendants d ON o.parent_id = d.id
            ),
            eligible AS (
                SELECT ti.id
                FROM training_items ti
                JOIN decoy_puzzles dp ON dp.training_item_id = ti.id
                WHERE ti.id NOT IN (
                    SELECT training_item_id FROM subset_training_items
                    WHERE subset_id = :sid
                )
                  AND (:counts_len = 0 OR jsonb_array_length(dp.accepted_moves) = ANY(:accepted_counts))
                  AND (:excl_count = 0 OR ti.id != ALL(:excl_ids))
            ),
            weighted AS (
                SELECT
                    e.id,
                    CASE
                        WHEN :opening_strength = 0 THEN 1.0
                        WHEN EXISTS (
                            SELECT 1 FROM decoy_puzzles dp2
                            JOIN source_games g2 ON g2.id = dp2.game_id
                            WHERE dp2.training_item_id = e.id
                              AND g2.opening_id IN (SELECT id FROM opening_descendants)
                        ) THEN 1.0
                        ELSE 1.0 - :opening_strength
                    END AS weight
                FROM eligible e
            )
            SELECT id
            FROM weighted
            WHERE weight > 0
            ORDER BY ln(random()) / weight DESC
            LIMIT :count
        """),
        {
            "sid": subset_id,
            "opening_keys": opening_items,
            "opening_strength": opening_strength,
            "accepted_counts": accepted_counts,
            "counts_len": len(accepted_counts),
            "count": count,
            "excl_ids": exclude_ti_ids or [],
            "excl_count": len(exclude_ti_ids) if exclude_ti_ids else 0,
        },
    ).all()

    return [row.id for row in rows]


def _resolve_excluded_ti_ids(exclude_subset_ids: list[int]) -> list[int]:
    if not exclude_subset_ids:
        return []
    rows = db.session.execute(
        sa.text("SELECT training_item_id FROM subset_training_items WHERE subset_id = ANY(:ids)"),
        {"ids": exclude_subset_ids},
    ).all()
    return [row.training_item_id for row in rows]


def _sample_subset_ref(
    ref_entry: dict[str, object],
    subset_id: int,
    count: int,
    exclude_ti_ids: list[int] | None = None,
) -> list[int]:
    ref_id = int(ref_entry["subsetId"])  # type: ignore[call-overload]
    excl_srcs_raw = ref_entry.get("excludeSources") or []
    excl_srcs: list[str] = [str(s) for s in excl_srcs_raw] if isinstance(excl_srcs_raw, list) else []

    rows = db.session.execute(
        sa.text("""
            SELECT sti.training_item_id
            FROM subset_training_items sti
            JOIN training_items ti ON ti.id = sti.training_item_id
            WHERE sti.subset_id = :ref_id
              AND (:excl_src_count = 0 OR ti.source_type::text != ALL(:excl_srcs))
              AND sti.training_item_id NOT IN (
                  SELECT training_item_id FROM subset_training_items
                  WHERE subset_id = :sid
              )
              AND (:excl_count = 0 OR sti.training_item_id != ALL(:excl_ids))
            ORDER BY random()
            LIMIT :count
        """),
        {
            "ref_id": ref_id,
            "sid": subset_id,
            "excl_srcs": excl_srcs,
            "excl_src_count": len(excl_srcs),
            "excl_ids": exclude_ti_ids or [],
            "excl_count": len(exclude_ti_ids) if exclude_ti_ids else 0,
            "count": count,
        },
    ).all()

    return [row.training_item_id for row in rows]


def _sample_all_sources(
    sources: list[dict],
    subset_id: int,
    total_count: int,
    subset_refs: list[dict] | None = None,
    exclude_subset_ids: list[int] | None = None,
) -> list[int]:
    _subset_refs = subset_refs or []
    exclude_ti_ids = _resolve_excluded_ti_ids(exclude_subset_ids or [])

    all_entries: list[dict] = [*sources, *_subset_refs]
    counts = _distribute_counts(all_entries, total_count)

    all_ids: list[int] = []
    for entry, count in zip(all_entries, counts):
        if count == 0:
            continue
        if "subsetId" in entry:
            ids = _sample_subset_ref(entry, subset_id, count, exclude_ti_ids)
        else:
            cfg: dict[str, object] = entry.get("config") or {}
            source = entry["source"]
            if source == "LICHESS_TACTIC":
                ids = _sample_lichess_tactics(cfg, subset_id, count, exclude_ti_ids)
            elif source == "SCRAPED_POSITIONAL":
                ids = _sample_scraped_positionals(cfg, subset_id, count, exclude_ti_ids)
            elif source == "DECOY":
                ids = _sample_decoys(cfg, subset_id, count, exclude_ti_ids)
            else:
                ids = []
        all_ids.extend(ids)
    random.shuffle(all_ids)
    return all_ids


def _sample_and_insert(
    subset_id: int,
    sources: list[dict],
    count: int,
    subset_refs: list[dict] | None = None,
    exclude_subset_ids: list[int] | None = None,
) -> int:
    sampled_ids = _sample_all_sources(sources, subset_id, count, subset_refs, exclude_subset_ids)

    if not sampled_ids:
        return 0

    existing_max: int | None = db.session.execute(
        sa.select(sa.func.max(SubsetTrainingItem.position)).where(
            SubsetTrainingItem.subset_id == subset_id,
        )
    ).scalar()
    start_pos = (existing_max + 1) if existing_max is not None else 0

    db.session.execute(
        sa.insert(SubsetTrainingItem).values(
            [
                {
                    "subset_id": subset_id,
                    "training_item_id": tid,
                    "position": start_pos + i,
                }
                for i, tid in enumerate(sampled_ids)
            ]
        )
    )
    return len(sampled_ids)


def create_subset(user_id: int, name: str, puzzle_count: int) -> Subset:
    name = name.strip()
    if not name:
        raise ValidationError("Name required", "Please provide a name for the subset.")
    if not (5 <= puzzle_count <= 1000):
        raise ValidationError("Invalid puzzle count", "The puzzle count must be between 5 and 1,000.")
    subset = Subset(
        user_id=user_id,
        name=name,
        puzzle_count=puzzle_count,
        config=copy.deepcopy(DEFAULT_SUBSET_CONFIG),
    )
    db.session.add(subset)
    db.session.commit()
    return subset


def save_config(
    subset_id: int,
    user_id: int,
    puzzle_count: int,
    config: dict[str, object],
) -> Subset:
    subset = _get_owned_subset(subset_id, user_id)
    if subset.locked_at is not None:
        raise ConflictError("Subset is locked", "This subset has been locked and can no longer be modified.")
    if not (5 <= puzzle_count <= 1000):
        raise ValidationError("Invalid puzzle count", "The puzzle count must be between 5 and 1,000.")
    _validate_config(config)

    subset.puzzle_count = puzzle_count
    subset.config = config
    db.session.commit()
    return subset


def fill(subset_id: int, user_id: int) -> tuple[int, int]:
    subset = _get_owned_unlocked_subset(subset_id, user_id)
    if subset.config is None or subset.puzzle_count is None:
        raise ValidationError("Configuration required", "A configuration must be set before performing this action.")

    cfg = subset.config or {}
    sources: list[dict] = cfg.get("sources", [])  # type: ignore[assignment]
    subset_refs: list[dict] = cfg.get("subsetRefs", [])  # type: ignore[assignment]
    exclude_subset_ids: list[int] = cfg.get("excludeSubsets", [])  # type: ignore[assignment]
    if not sources and not subset_refs:
        raise ValidationError("Configuration required", "A configuration must be set before performing this action.")

    needed = subset.puzzle_count - _active_count(subset_id)
    if needed <= 0:
        return 0, 0

    filled = _sample_and_insert(
        subset_id=subset_id,
        sources=sources,
        count=needed,
        subset_refs=subset_refs,
        exclude_subset_ids=exclude_subset_ids,
    )
    db.session.commit()
    return filled, needed


def clear_puzzles(subset_id: int, user_id: int) -> None:
    _get_owned_unlocked_subset(subset_id, user_id)
    db.session.execute(
        sa.delete(SubsetTrainingItem).where(SubsetTrainingItem.subset_id == subset_id)
    )
    db.session.commit()


def restore_puzzle(subset_id: int, training_item_id: int, user_id: int) -> None:
    _get_owned_unlocked_subset(subset_id, user_id)
    training_item_exists = db.session.scalar(
        sa.select(sa.func.count()).select_from(TrainingItem).where(TrainingItem.id == training_item_id)
    )
    if not training_item_exists:
        raise NotFoundError("Puzzle not found", "The requested puzzle does not exist.")
    already_present = db.session.scalar(
        sa.select(sa.func.count()).where(
            SubsetTrainingItem.subset_id == subset_id,
            SubsetTrainingItem.training_item_id == training_item_id,
        )
    )
    if already_present:
        raise ConflictError("Puzzle already in subset", "This puzzle is already part of the subset.")

    existing_max: int | None = db.session.scalar(
        sa.select(sa.func.max(SubsetTrainingItem.position)).where(SubsetTrainingItem.subset_id == subset_id)
    )
    db.session.add(
        SubsetTrainingItem(
            subset_id=subset_id,
            training_item_id=training_item_id,
            position=(existing_max + 1) if existing_max is not None else 0,
        )
    )
    db.session.commit()


def _active_count(subset_id: int) -> int:
    return db.session.execute(
        sa.select(sa.func.count()).where(SubsetTrainingItem.subset_id == subset_id)
    ).scalar_one()


def _get_owned_unlocked_subset(subset_id: int, user_id: int) -> Subset:
    subset = _get_owned_subset(subset_id, user_id)
    if subset.locked_at is not None:
        raise ConflictError("Subset is locked", "This subset has been locked and can no longer be modified.")
    return subset


def discard_puzzle(subset_id: int, training_item_id: int, user_id: int) -> None:
    subset = _get_owned_subset(subset_id, user_id)
    if subset.locked_at is not None:
        raise ConflictError("Subset is locked", "This subset has been locked and can no longer be modified.")

    row = db.session.execute(
        sa.select(SubsetTrainingItem).where(
            SubsetTrainingItem.subset_id == subset_id,
            SubsetTrainingItem.training_item_id == training_item_id,
        )
    ).scalar_one_or_none()
    if row is None:
        raise NotFoundError("Puzzle not found", "The requested puzzle could not be found in this subset.")

    db.session.delete(row)
    db.session.commit()


def lock_subset(subset_id: int, user_id: int) -> Subset:
    subset = _get_owned_subset(subset_id, user_id)
    if subset.locked_at is not None:
        raise ConflictError("Already locked", "This subset is already locked.")

    active_count: int = db.session.execute(
        sa.select(sa.func.count()).where(SubsetTrainingItem.subset_id == subset_id)
    ).scalar_one()
    if active_count == 0:
        raise ValidationError("No puzzles", "A subset must have at least one puzzle before it can be locked.")

    subset.locked_at = datetime.now(UTC)
    subset.locked_puzzle_count = active_count
    db.session.commit()
    return subset


SUBSET_TRAINING_ITEMS_TABLE: TableContract[SqlQuery] = TableContract(
    name="subsetTrainingItems",
    path="/subsets/<int:subset_id>/training-items",
    filters={
        "sourceType": multi(list(TRAINING_ITEM_SOURCE_VALUES), apply=sql_column("source_type")),
        "rating": range_filter(apply=sql_column("rating", as_int=True)),
    },
    sorts={
        "position": sql_sort("position"),
        "rating": sql_sort("rating"),
        "popularity": sql_sort("popularity"),
        "nbPlays": sql_sort("nb_plays"),
    },
    default_sort=("position", "asc"),
)


def list_subset_training_items(subset_id: int, user_id: int, tq: TableQuery[SqlQuery]) -> dict[str, object]:
    _get_viewable_subset(subset_id, user_id)
    base_sql = """
        WITH base AS (
            SELECT
                sti.training_item_id,
                sti.position,
                ti.source_type::text AS source_type,
                COALESCE(lt.rating, spd.min_rating) AS rating,
                lt.popularity,
                lt.nb_plays
            FROM subset_training_items sti
            JOIN training_items ti ON ti.id = sti.training_item_id
            LEFT JOIN lichess_tactics lt ON lt.training_item_id = sti.training_item_id
            LEFT JOIN scraped_positional_puzzles spp ON spp.training_item_id = sti.training_item_id
            LEFT JOIN scraped_positional_difficulties spd ON spd.id = spp.difficulty_id
            WHERE sti.subset_id = :subset_id
        )
    """
    query = tq.apply(SqlQuery(params={"subset_id": subset_id}))
    rows = db.session.execute(
        sa.text(
            f"{base_sql} SELECT *, COUNT(*) OVER() AS total_count FROM base {query.where} "
            f"ORDER BY {query.order_by}, training_item_id LIMIT :page_limit OFFSET :page_offset"
        ),
        {**query.params, **tq.paginator.params},
    ).all()
    total = int(rows[0].total_count) if rows else 0
    payloads = get_content_batch([row.training_item_id for row in rows])
    items: list[dict[str, object]] = [
        {
            "trainingItemId": row.training_item_id,
            "position": row.position,
            "source": payloads[row.training_item_id].metadata.to_api_dict(),
            "ratingDisplay": payloads[row.training_item_id].rating_display,
            "popularity": row.popularity,
            "nbPlays": row.nb_plays,
            "analysisUrl": payloads[row.training_item_id].analysis_url,
        }
        for row in rows
    ]
    return {"items": items, "total": total}


def list_active_puzzles(
    subset_id: int,
    user_id: int,
    page: int,
    sort: str | None,
    order: str,
) -> dict[str, object]:
    _get_viewable_subset(subset_id, user_id)

    total: int = db.session.execute(
        sa.select(sa.func.count()).where(SubsetTrainingItem.subset_id == subset_id)
    ).scalar_one()

    total_pages = max(1, (total + PAGE_SIZE - 1) // PAGE_SIZE)
    page = max(1, min(page, total_pages))
    offset = (page - 1) * PAGE_SIZE

    # For mixed-source subsets, sort is only meaningful for lichess-specific columns.
    # Fall back to insertion order when the sort column doesn't apply universally.
    sort_col = VALID_SORT_COLUMNS.get(sort or "", "sti.position")
    order_dir = "DESC" if order == "desc" else "ASC"

    # Fetch the paginated training item IDs across all source types.
    ti_rows = db.session.execute(
        sa.text(f"""
            SELECT sti.training_item_id, ti.source_type::text AS source_type
            FROM subset_training_items sti
            JOIN training_items ti ON ti.id = sti.training_item_id
            LEFT JOIN lichess_tactics lt ON lt.training_item_id = sti.training_item_id
            WHERE sti.subset_id = :sid
            ORDER BY {sort_col} {order_dir}
            LIMIT :limit OFFSET :offset
        """),
        {"sid": subset_id, "limit": PAGE_SIZE, "offset": offset},
    ).all()

    if not ti_rows:
        return {"puzzles": [], "page": page, "pageSize": PAGE_SIZE, "totalPages": total_pages, "total": total}

    lichess_ti_ids = [r.training_item_id for r in ti_rows if r.source_type == "LICHESS_TACTIC"]
    positional_ti_ids = [r.training_item_id for r in ti_rows if r.source_type == "SCRAPED_POSITIONAL"]
    decoy_ti_ids = [r.training_item_id for r in ti_rows if r.source_type == "DECOY"]

    # ── Lichess tactics ──────────────────────────────────────────────────────
    lichess_rows = db.session.execute(
        sa.text("""
            SELECT p.id, p.puzzle_id, p.rating, p.popularity, p.nb_plays,
                   p.training_item_id, p.fen, g.lichess_id AS game_lichess_id
            FROM lichess_tactics p
            LEFT JOIN source_games g ON g.id = p.game_id
            WHERE p.training_item_id = ANY(:ids)
        """),
        {"ids": lichess_ti_ids},
    ).all() if lichess_ti_ids else []

    lichess_by_ti: dict[int, Any] = {r.training_item_id: r for r in lichess_rows}
    lichess_ids = [r.id for r in lichess_rows]

    lt_theme_map: dict[int, list[dict[str, str]]] = {}
    lt_opening_map: dict[int, list[dict[str, str]]] = {}
    if lichess_ids:
        for tr in db.session.execute(
            sa.text("""
                SELECT ltl.lichess_tactic_id, t.name, t.display_name
                FROM lichess_tactic_theme_links ltl
                JOIN lichess_tactic_themes t ON t.id = ltl.lichess_tactic_theme_id
                WHERE ltl.lichess_tactic_id = ANY(:ids)
            """),
            {"ids": lichess_ids},
        ).all():
            lt_theme_map.setdefault(tr.lichess_tactic_id, []).append(
                {"name": tr.name, "displayName": tr.display_name or tr.name}
            )
        for or_ in db.session.execute(
            sa.text("""
                SELECT lto.lichess_tactic_id, o.name, o.display_name, o.eco
                FROM lichess_tactic_openings lto
                JOIN openings o ON o.id = lto.opening_id
                WHERE lto.lichess_tactic_id = ANY(:ids)
            """),
            {"ids": lichess_ids},
        ).all():
            lt_opening_map.setdefault(or_.lichess_tactic_id, []).append(
                {"name": or_.name, "displayName": or_.display_name or or_.name, "eco": or_.eco}
            )

    # ── Scraped positionals ──────────────────────────────────────────────────
    positional_rows = db.session.execute(
        sa.text("""
            SELECT p.id, p.internal_id, p.training_item_id, p.fen,
                   g.lichess_id AS game_lichess_id,
                   d.value AS difficulty, d.label AS difficulty_label,
                   d.min_rating AS difficulty_min_rating, d.max_rating AS difficulty_max_rating,
                   o.name AS opening_name, o.display_name AS opening_display_name, o.eco AS opening_eco
            FROM scraped_positional_puzzles p
            JOIN scraped_positional_difficulties d ON d.id = p.difficulty_id
            LEFT JOIN source_games g ON g.id = p.game_id
            LEFT JOIN openings o ON o.id = p.opening_id
            WHERE p.training_item_id = ANY(:ids)
        """),
        {"ids": positional_ti_ids},
    ).all() if positional_ti_ids else []

    positional_by_ti: dict[int, Any] = {r.training_item_id: r for r in positional_rows}
    positional_ids = [r.id for r in positional_rows]

    sp_theme_map: dict[int, list[dict[str, str]]] = {}
    if positional_ids:
        for tr in db.session.execute(
            sa.text("""
                SELECT sptl.positional_puzzle_id, t.name, t.display_name
                FROM scraped_positional_theme_links sptl
                JOIN scraped_positional_themes t ON t.id = sptl.positional_theme_id
                WHERE sptl.positional_puzzle_id = ANY(:ids)
            """),
            {"ids": positional_ids},
        ).all():
            sp_theme_map.setdefault(tr.positional_puzzle_id, []).append(
                {"name": tr.name, "displayName": tr.display_name or tr.name}
            )

    # ── Decoys ───────────────────────────────────────────────────────────────
    decoy_rows = db.session.execute(
        sa.text("""
            SELECT dp.id, dp.training_item_id, dp.best_cp, dp.move_number, dp.fen,
                   g.lichess_id AS game_lichess_id,
                   o.name AS opening_name, o.display_name AS opening_display_name, o.eco AS opening_eco
            FROM decoy_puzzles dp
            LEFT JOIN source_games g ON g.id = dp.game_id
            LEFT JOIN openings o ON o.id = g.opening_id
            WHERE dp.training_item_id = ANY(:ids)
        """),
        {"ids": decoy_ti_ids},
    ).all() if decoy_ti_ids else []

    decoy_by_ti: dict[int, Any] = {r.training_item_id: r for r in decoy_rows}

    # ── Assemble in original page order ─────────────────────────────────────
    puzzles: list[dict[str, object]] = []
    for ti_row in ti_rows:
        ti_id = ti_row.training_item_id
        if ti_row.source_type == "LICHESS_TACTIC":
            r = lichess_by_ti.get(ti_id)
            if r is None:
                continue
            lt_openings = lt_opening_map.get(r.id, [])
            opening = lt_openings[-1] if lt_openings else None
            fen_parts = r.fen.split()
            ply = _ply_from_fen(r.fen)
            analysis_url = lichess_analysis_url(
                r.game_lichess_id, r.fen, ply,
                player_is_white=len(fen_parts) > 1 and fen_parts[1] == "w",
            )
            puzzles.append({
                "sourceType": "LICHESS_TACTIC",
                "trainingItemId": ti_id,
                "puzzleId": r.puzzle_id,
                "rating": r.rating,
                "popularity": r.popularity,
                "nbPlays": r.nb_plays,
                "analysisUrl": analysis_url,
                "trainingUrl": f"https://lichess.org/training/{r.puzzle_id}",
                "ratingDisplay": str(r.rating),
                "themes": lt_theme_map.get(r.id, []),
                "opening": opening,
            })
        elif ti_row.source_type == "SCRAPED_POSITIONAL":
            r = positional_by_ti.get(ti_id)
            if r is None:
                continue
            opening = (
                {"name": r.opening_name, "displayName": r.opening_display_name or r.opening_name, "eco": r.opening_eco}
                if r.opening_name else None
            )
            fen_parts = r.fen.split()
            ply = _ply_from_fen(r.fen)
            analysis_url = lichess_analysis_url(
                r.game_lichess_id, r.fen, ply,
                player_is_white=len(fen_parts) > 1 and fen_parts[1] == "w",
            )
            if r.difficulty_min_rating is not None and r.difficulty_max_rating is not None:
                pos_rating_display: str | None = f"{r.difficulty_min_rating}–{r.difficulty_max_rating}"
            elif r.difficulty_label:
                pos_rating_display = r.difficulty_label
            else:
                pos_rating_display = None
            puzzles.append({
                "sourceType": "SCRAPED_POSITIONAL",
                "trainingItemId": ti_id,
                "internalId": r.internal_id,
                "analysisUrl": analysis_url,
                "trainingUrl": None,
                "ratingDisplay": pos_rating_display,
                "difficulty": r.difficulty,
                "difficultyLabel": r.difficulty_label,
                "difficultyMinRating": r.difficulty_min_rating,
                "difficultyMaxRating": r.difficulty_max_rating,
                "themes": sp_theme_map.get(r.id, []),
                "opening": opening,
            })
        elif ti_row.source_type == "DECOY":
            r = decoy_by_ti.get(ti_id)
            if r is None:
                continue
            opening = (
                {"name": r.opening_name, "displayName": r.opening_display_name or r.opening_name, "eco": r.opening_eco}
                if r.opening_name else None
            )
            fen_parts = r.fen.split()
            decoy_analysis_url = lichess_analysis_url(
                r.game_lichess_id, r.fen, r.move_number,
                player_is_white=len(fen_parts) > 1 and fen_parts[1] == "b",
            )
            puzzles.append({
                "sourceType": "DECOY",
                "trainingItemId": ti_id,
                "bestCp": r.best_cp,
                "analysisUrl": decoy_analysis_url,
                "trainingUrl": None,
                "ratingDisplay": None,
                "opening": opening,
            })

    return {"puzzles": puzzles, "page": page, "pageSize": PAGE_SIZE, "totalPages": total_pages, "total": total}


def _lichess_stats(
    training_item_ids: list[int],
    config: dict[str, object],
) -> dict[str, object]:
    _rating_val = config.get("rating")
    rating_cfg: dict[str, object] = _rating_val if isinstance(_rating_val, dict) else {}
    _min = rating_cfg.get("min")
    _max = rating_cfg.get("max")
    rating_min: int | None = int(_min) if isinstance(_min, (int, float)) else None
    rating_max: int | None = int(_max) if isinstance(_max, (int, float)) else None

    if not training_item_ids:
        rating_buckets: list[dict[str, int]] = []
        if rating_min is not None and rating_max is not None:
            start = (rating_min // RATING_BUCKET_SIZE) * RATING_BUCKET_SIZE
            end = ((rating_max + RATING_BUCKET_SIZE - 1) // RATING_BUCKET_SIZE) * RATING_BUCKET_SIZE
            rating_buckets = [
                {"min": b, "max": b + RATING_BUCKET_SIZE, "count": 0}
                for b in range(start, end, RATING_BUCKET_SIZE)
            ]
        return {
            "count": 0,
            "ratingBuckets": rating_buckets,
            "themes": [],
            "openings": [],
            "avgPopularity": 0,
            "avgNbPlays": 0,
            "avgRating": 0,
            "noOpeningCount": 0,
            "ratingRange": {"min": rating_min, "max": rating_max, "step": RATING_BUCKET_SIZE},
        }

    tactic_rows = db.session.execute(
        sa.text("""
            SELECT lt.id, lt.rating, lt.popularity, lt.nb_plays
            FROM lichess_tactics lt
            WHERE lt.training_item_id = ANY(:ids)
        """),
        {"ids": training_item_ids},
    ).all()

    lt_ids = [r.id for r in tactic_rows]
    count = len(tactic_rows)
    avg_popularity = sum(r.popularity for r in tactic_rows) / count
    avg_nb_plays = sum(r.nb_plays for r in tactic_rows) / count
    avg_rating = round(sum(r.rating for r in tactic_rows) / count)

    actual_min = rating_min if rating_min is not None else min(r.rating for r in tactic_rows)
    actual_max = rating_max if rating_max is not None else max(r.rating for r in tactic_rows)
    start_bucket = (actual_min // RATING_BUCKET_SIZE) * RATING_BUCKET_SIZE
    end_bucket = ((actual_max + RATING_BUCKET_SIZE - 1) // RATING_BUCKET_SIZE) * RATING_BUCKET_SIZE
    bucket_map: dict[int, int] = {b: 0 for b in range(start_bucket, end_bucket, RATING_BUCKET_SIZE)}
    for r in tactic_rows:
        b = (r.rating // RATING_BUCKET_SIZE) * RATING_BUCKET_SIZE
        if b in bucket_map:
            bucket_map[b] += 1
    rating_buckets = [
        {"min": k, "max": k + RATING_BUCKET_SIZE, "count": v}
        for k, v in sorted(bucket_map.items())
    ]

    theme_rows = db.session.execute(
        sa.text("""
            SELECT t.name, t.display_name, t.description, COUNT(*) AS cnt
            FROM lichess_tactic_theme_links ltl
            JOIN lichess_tactic_themes t ON t.id = ltl.lichess_tactic_theme_id
            WHERE ltl.lichess_tactic_id = ANY(:ids)
            GROUP BY t.name, t.display_name, t.description
            ORDER BY cnt DESC
        """),
        {"ids": lt_ids},
    ).all()
    themes: list[dict[str, object]] = [
        {"name": r.name, "displayName": r.display_name, "description": r.description, "count": r.cnt}
        for r in theme_rows
    ]

    opening_rows = db.session.execute(
        sa.text("""
            SELECT o.name, o.display_name, COUNT(*) AS cnt
            FROM lichess_tactic_openings lto
            JOIN openings o ON o.id = lto.opening_id
            WHERE lto.lichess_tactic_id = ANY(:ids)
            GROUP BY o.name, o.display_name
            ORDER BY cnt DESC
        """),
        {"ids": lt_ids},
    ).all()
    openings: list[dict[str, object]] = [
        {"name": r.name, "displayName": r.display_name, "count": r.cnt} for r in opening_rows
    ]

    with_opening: int = db.session.execute(
        sa.text("""
            SELECT COUNT(DISTINCT lichess_tactic_id)
            FROM lichess_tactic_openings
            WHERE lichess_tactic_id = ANY(:ids)
        """),
        {"ids": lt_ids},
    ).scalar() or 0

    return {
        "count": count,
        "ratingBuckets": rating_buckets,
        "themes": themes,
        "openings": openings,
        "avgPopularity": round(avg_popularity, 1),
        "avgNbPlays": round(avg_nb_plays, 1),
        "avgRating": avg_rating,
        "noOpeningCount": count - with_opening,
        "ratingRange": {"min": rating_min, "max": rating_max, "step": RATING_BUCKET_SIZE},
    }


def _positional_stats(training_item_ids: list[int]) -> dict[str, object]:
    if not training_item_ids:
        return {"count": 0, "difficultyDistribution": [], "themes": [], "openings": []}

    diff_rows = db.session.execute(
        sa.text("""
            SELECT spd.value, spd.label, COUNT(*) AS cnt
            FROM scraped_positional_puzzles spp
            JOIN scraped_positional_difficulties spd ON spd.id = spp.difficulty_id
            WHERE spp.training_item_id = ANY(:ids)
            GROUP BY spd.value, spd.label
            ORDER BY spd.value
        """),
        {"ids": training_item_ids},
    ).all()
    difficulty_distribution: list[dict[str, object]] = [
        {"value": r.value, "label": r.label, "count": r.cnt} for r in diff_rows
    ]

    theme_rows = db.session.execute(
        sa.text("""
            SELECT spt.name, spt.display_name, COUNT(*) AS cnt
            FROM scraped_positional_puzzles spp
            JOIN scraped_positional_theme_links sptl ON sptl.positional_puzzle_id = spp.id
            JOIN scraped_positional_themes spt ON spt.id = sptl.positional_theme_id
            WHERE spp.training_item_id = ANY(:ids)
            GROUP BY spt.name, spt.display_name
            ORDER BY cnt DESC
        """),
        {"ids": training_item_ids},
    ).all()
    themes: list[dict[str, object]] = [
        {"name": r.name, "displayName": r.display_name, "count": r.cnt} for r in theme_rows
    ]

    opening_rows = db.session.execute(
        sa.text("""
            SELECT o.name, o.display_name, COUNT(*) AS cnt
            FROM scraped_positional_puzzles spp
            JOIN openings o ON o.id = spp.opening_id
            WHERE spp.training_item_id = ANY(:ids)
              AND spp.opening_id IS NOT NULL
            GROUP BY o.name, o.display_name
            ORDER BY cnt DESC
        """),
        {"ids": training_item_ids},
    ).all()
    openings: list[dict[str, object]] = [
        {"name": r.name, "displayName": r.display_name, "count": r.cnt} for r in opening_rows
    ]

    return {
        "count": len(training_item_ids),
        "difficultyDistribution": difficulty_distribution,
        "themes": themes,
        "openings": openings,
    }


def _decoy_stats(training_item_ids: list[int]) -> dict[str, object]:
    if not training_item_ids:
        return {"count": 0, "openings": [], "avgAcceptedMoves": None, "avgMoveNumber": None, "avgPlayerRating": None}

    averages = db.session.execute(
        sa.text("""
            SELECT
                AVG(jsonb_array_length(dp.accepted_moves)) AS accepted_moves,
                AVG(dp.move_number) AS move_number,
                AVG((g.white_elo + g.black_elo) / 2.0) AS player_rating
            FROM decoy_puzzles dp
            LEFT JOIN source_games g ON g.id = dp.game_id
            WHERE dp.training_item_id = ANY(:ids)
        """),
        {"ids": training_item_ids},
    ).one()

    opening_rows = db.session.execute(
        sa.text("""
            SELECT o.name, o.display_name, COUNT(*) AS cnt
            FROM decoy_puzzles dp
            LEFT JOIN source_games g ON g.id = dp.game_id
            LEFT JOIN openings o ON o.id = g.opening_id
            WHERE dp.training_item_id = ANY(:ids)
              AND o.name IS NOT NULL
            GROUP BY o.name, o.display_name
            ORDER BY cnt DESC
        """),
        {"ids": training_item_ids},
    ).all()
    openings: list[dict[str, object]] = [
        {"name": r.name, "displayName": r.display_name, "count": r.cnt} for r in opening_rows
    ]

    return {
        "count": len(training_item_ids),
        "openings": openings,
        "avgAcceptedMoves": _rounded(averages.accepted_moves, 1),
        "avgMoveNumber": _rounded(averages.move_number, 0),
        "avgPlayerRating": _rounded(averages.player_rating, 0),
    }


def _rounded(value: object, digits: int) -> float | None:
    if value is None:
        return None
    rounded = round(float(str(value)), digits)
    return int(rounded) if digits == 0 else rounded


def get_stats(subset_id: int, user_id: int) -> dict[str, object]:
    subset = _get_viewable_subset(subset_id, user_id)

    item_rows = db.session.execute(
        sa.text("""
            SELECT ti.id, ti.source_type::text AS source_type
            FROM subset_training_items sti
            JOIN training_items ti ON ti.id = sti.training_item_id
            WHERE sti.subset_id = :sid
        """),
        {"sid": subset_id},
    ).all()

    total = len(item_rows)
    by_source: dict[str, list[int]] = {}
    for r in item_rows:
        by_source.setdefault(r.source_type, []).append(r.id)

    sources_config: list[dict] = (subset.config or {}).get("sources", [])  # type: ignore[assignment]
    configured_sources = {s["source"] for s in sources_config if isinstance(s, dict) and "source" in s}

    sources_out: dict[str, object] = {}

    if "LICHESS_TACTIC" in configured_sources or "LICHESS_TACTIC" in by_source:
        lt_config: dict[str, object] = next(
            (s.get("config") or {} for s in sources_config if s.get("source") == "LICHESS_TACTIC"),
            {},
        )
        sources_out["LICHESS_TACTIC"] = _lichess_stats(
            by_source.get("LICHESS_TACTIC", []), lt_config
        )

    if "SCRAPED_POSITIONAL" in configured_sources or "SCRAPED_POSITIONAL" in by_source:
        sources_out["SCRAPED_POSITIONAL"] = _positional_stats(
            by_source.get("SCRAPED_POSITIONAL", [])
        )

    if "DECOY" in configured_sources or "DECOY" in by_source:
        sources_out["DECOY"] = _decoy_stats(by_source.get("DECOY", []))

    return {"sources": sources_out, "totalActive": total}


def whole_percentages(counts: list[int]) -> list[int]:
    total = sum(counts)
    if total == 0:
        return [0 for _ in counts]
    exact = [c * 100 / total for c in counts]
    floors = [int(x) for x in exact]
    by_remainder = sorted(range(len(counts)), key=lambda i: exact[i] - floors[i], reverse=True)
    for i in by_remainder[: 100 - sum(floors)]:
        floors[i] += 1
    return floors


def subset_summaries(subset_ids: list[int]) -> dict[int, dict[str, object]]:
    if not subset_ids:
        return {}
    rows = db.session.execute(
        sa.text("""
            SELECT sti.subset_id, ti.source_type::text AS source_type, COUNT(*) AS cnt,
                   MIN(lt.rating) AS min_rating, MAX(lt.rating) AS max_rating
            FROM subset_training_items sti
            JOIN training_items ti ON ti.id = sti.training_item_id
            LEFT JOIN lichess_tactics lt ON lt.training_item_id = ti.id
            WHERE sti.subset_id = ANY(:ids)
            GROUP BY sti.subset_id, ti.source_type
        """),
        {"ids": subset_ids},
    ).all()

    grouped: dict[int, list[Any]] = {}
    for row in rows:
        grouped.setdefault(int(row.subset_id), []).append(row)

    summaries: dict[int, dict[str, object]] = {}
    for subset_id in subset_ids:
        source_rows = sorted(
            grouped.get(subset_id, []),
            key=lambda r: TRAINING_ITEM_SOURCE_VALUES.index(str(r.source_type)),
        )
        percents = whole_percentages([int(r.cnt) for r in source_rows])
        mins = [int(r.min_rating) for r in source_rows if r.min_rating is not None]
        maxes = [int(r.max_rating) for r in source_rows if r.max_rating is not None]
        summaries[subset_id] = {
            "activeCount": sum(int(r.cnt) for r in source_rows),
            "puzzleTypeMix": [
                {"source": str(r.source_type), "percent": pct}
                for r, pct in zip(source_rows, percents, strict=True)
            ],
            "ratingRange": {"min": min(mins), "max": max(maxes)} if mins else None,
        }
    return summaries


def trained_subset_ids(subset_ids: list[int], user_id: int) -> set[int]:
    if not subset_ids:
        return set()
    rows = db.session.execute(
        sa.text("""
            SELECT DISTINCT s.subset_id
            FROM schedules s
            JOIN trainings t ON t.schedule_id = s.id
            JOIN runs r ON r.training_id = t.id
            WHERE s.subset_id = ANY(:ids)
              AND t.user_id = :uid
              AND r.completed_at IS NOT NULL
        """),
        {"ids": subset_ids, "uid": user_id},
    ).scalars()
    return {int(subset_id) for subset_id in rows}


def _selectable_subsets(subsets: list[Subset], user_id: int) -> list[dict[str, object]]:
    owner_ids = {s.user_id for s in subsets}
    owners = (
        {u.id: u for u in db.session.scalars(sa.select(User).where(User.id.in_(owner_ids))).all()}
        if owner_ids
        else {}
    )
    summaries = subset_summaries([s.id for s in subsets])
    trained_ids = trained_subset_ids([s.id for s in subsets], user_id)
    items: list[dict[str, object]] = []
    for s in subsets:
        summary = summaries[s.id]
        if s.locked_at is not None:
            status = "locked"
        elif summary["activeCount"]:
            status = "filled"
        else:
            status = "draft"
        items.append({
            "id": s.id,
            "name": s.name,
            "status": status,
            "puzzleCount": summary["activeCount"],
            "ownedBy": user_ref(owners[s.user_id]),
            "puzzleTypeMix": summary["puzzleTypeMix"],
            "ratingRange": summary["ratingRange"],
            "createdAt": s.created_at.isoformat(),
            "lockedAt": s.locked_at.isoformat() if s.locked_at else None,
            "hasTrained": s.id in trained_ids,
        })
    return items


def get_subsets_by_ids(user_id: int, ids: list[int]) -> list[dict[str, object]]:
    if not ids:
        return []
    rows = db.session.scalars(
        sa.select(Subset).where(
            Subset.id.in_(ids),
            sa.or_(Subset.locked_at.is_not(None), Subset.user_id == user_id),
        )
    ).all()
    return _selectable_subsets(list(rows), user_id)


_SUBSET_STATUS_SQL: dict[str, str] = {
    "locked": "sub.locked_at IS NOT NULL",
    "filled": (
        "sub.locked_at IS NULL"
        " AND EXISTS (SELECT 1 FROM subset_training_items sti WHERE sti.subset_id = sub.id)"
    ),
    "draft": (
        "sub.locked_at IS NULL"
        " AND NOT EXISTS (SELECT 1 FROM subset_training_items sti WHERE sti.subset_id = sub.id)"
    ),
}


SUBSETS_TABLE: TableContract[SqlQuery] = TableContract(
    name="subsets",
    path="/subsets",
    search=sql_search("sub.name"),
    filters={
        "userId": entity(apply=sql_column("sub.user_id")),
        "status": multi(["draft", "filled", "locked"], apply=sql_status(_SUBSET_STATUS_SQL)),
        "date": date_filter(apply=sql_column("DATE(COALESCE(sub.locked_at, sub.created_at))")),
        "puzzleCount": range_filter(apply=sql_column("COALESCE(sub.locked_puzzle_count, sub.puzzle_count)", as_int=True)),
    },
    sorts={
        "name": sql_sort("sub.name"),
        "puzzleCount": sql_sort("COALESCE(sub.locked_puzzle_count, sub.puzzle_count)"),
        "date": sql_sort("COALESCE(sub.locked_at, sub.created_at)"),
    },
    default_sort=("date", "desc"),
    params={"locked": "bool"},
)


def list_subsets(user_id: int, tq: TableQuery[SqlQuery]) -> dict[str, object]:
    locked_only = tq.flag("locked")
    paginator = tq.paginator
    if locked_only:
        access_clause = "sub.locked_at IS NOT NULL"
    else:
        access_clause = "(sub.user_id = :uid OR (sub.locked_at IS NOT NULL AND sub.user_id != :uid))"

    query = tq.apply(SqlQuery(conditions=[access_clause], params={"uid": user_id}))
    params = query.params

    base_sql = f"""
        FROM subsets sub
        JOIN users u ON u.id = sub.user_id
        {query.where}
    """

    if locked_only:
        total: int | None = None
        limit_clause = ""
    else:
        total = int(db.session.execute(sa.text(f"SELECT COUNT(*) {base_sql}"), params).scalar_one())
        params.update(paginator.params)
        limit_clause = "LIMIT :page_limit OFFSET :page_offset"

    has_trained_col = ""
    if locked_only:
        has_trained_col = """,
                   EXISTS (
                       SELECT 1 FROM trainings t
                       JOIN schedules s ON s.id = t.schedule_id
                       JOIN runs r ON r.training_id = t.id
                       WHERE s.subset_id = sub.id
                         AND t.user_id = :uid
                         AND r.completed_at IS NOT NULL
                   ) AS has_trained"""

    rows = db.session.execute(
        sa.text(f"""
            SELECT sub.id, sub.name, sub.config,
                   COALESCE(sub.locked_puzzle_count, sub.puzzle_count) AS puzzle_count,
                   (
                       SELECT COUNT(*) FROM subset_training_items sti_count
                       WHERE sti_count.subset_id = sub.id
                   ) AS active_count,
                   sub.created_at, sub.locked_at,
                   u.id AS owner_id, u.display_name, u.avatar_url, u.last_seen_at, u.country_code,
                   CASE
                       WHEN sub.locked_at IS NOT NULL THEN 'locked'
                       WHEN EXISTS (
                           SELECT 1 FROM subset_training_items sti
                           WHERE sti.subset_id = sub.id LIMIT 1
                       ) THEN 'filled'
                       ELSE 'draft'
                   END AS status{has_trained_col}
            {base_sql}
            ORDER BY {query.order_by}, sub.id DESC
            {limit_clause}
        """),
        params,
    ).all()

    summaries = subset_summaries([int(row.id) for row in rows])
    items: list[dict[str, object]] = []
    for row in rows:
        summary = summaries[int(row.id)]
        item: dict[str, object] = {
            "id": row.id,
            "name": row.name,
            "status": row.status,
            "puzzleTypeMix": summary["puzzleTypeMix"],
            "ratingRange": summary["ratingRange"],
            "puzzleCount": row.puzzle_count,
            "activeCount": int(row.active_count),
            "config": row.config,
            "createdAt": row.created_at.isoformat(),
            "lockedAt": row.locked_at.isoformat() if row.locked_at else None,
            "ownedBy": user_ref_from_row(int(row.owner_id), row.display_name, row.avatar_url, row.last_seen_at, row.country_code),
        }
        if locked_only:
            item["hasTrained"] = bool(row.has_trained)
        items.append(item)

    return {"items": items, "total": total if total is not None else len(items)}


SUBSET_RUNS_TABLE: TableContract[SqlQuery] = TableContract(
    name="subsetRuns",
    path="/subsets/<int:subset_id>/runs",
    search=sql_search("u.display_name", "s.name"),
    filters={
        "userId": entity(apply=sql_column("t.user_id")),
        "scheduleId": entity(apply=sql_column("t.schedule_id")),
    },
    sorts={"startedAt": sql_sort("r.started_at")},
    default_sort=("startedAt", "desc"),
)


def list_subset_runs(subset_id: int, tq: TableQuery[SqlQuery]) -> dict[str, object]:
    paginator = tq.paginator
    query = tq.apply(SqlQuery(
        conditions=["s.subset_id = :subset_id", "r.aborted_at IS NULL"],
        params={"subset_id": subset_id},
    ))
    params = query.params
    where_sql = query.where
    order_by = f"{query.order_by}, r.id DESC"

    count_sql = f"""
        SELECT COUNT(*)
        FROM runs r
        JOIN trainings t ON r.training_id = t.id
        JOIN users u ON t.user_id = u.id
        JOIN schedules s ON t.schedule_id = s.id
        {where_sql}
    """
    total = int(db.session.execute(sa.text(count_sql), params).scalar_one())

    params.update(paginator.params)

    rows = db.session.execute(
        sa.text(f"""
            WITH run_stats AS (
                SELECT
                    rp.run_id,
                    COUNT(*) AS total_items,
                    SUM(CASE WHEN EXISTS (
                        SELECT 1 FROM training_attempts a
                        WHERE a.run_training_item_id = rp.id
                          AND a.status = 'solved' AND a.try_number = 1
                    ) THEN 1 ELSE 0 END) AS first_solved_count,
                    SUM(CASE WHEN EXISTS (
                        SELECT 1 FROM training_attempts a2
                        WHERE a2.run_training_item_id = rp.id
                          AND a2.status != 'in_progress'
                    ) THEN 1 ELSE 0 END) AS resolved_count
                FROM run_training_items rp
                WHERE rp.run_id IN (
                    SELECT r2.id FROM runs r2
                    JOIN trainings t2 ON r2.training_id = t2.id
                    JOIN schedules s2 ON t2.schedule_id = s2.id
                    WHERE s2.subset_id = :subset_id AND r2.aborted_at IS NULL
                )
                GROUP BY rp.run_id
            )
            SELECT
                r.id AS run_id,
                r.run_index,
                r.started_at,
                r.completed_at,
                t.user_id,
                u.display_name,
                u.avatar_url,
                u.last_seen_at,
                u.country_code,
                t.schedule_id,
                s.name AS schedule_name,
                COALESCE(rs.total_items, 0) AS total_items,
                COALESCE(rs.first_solved_count, 0) AS first_solved_count,
                COALESCE(rs.resolved_count, 0) AS resolved_count
            FROM runs r
            JOIN trainings t ON r.training_id = t.id
            JOIN users u ON t.user_id = u.id
            JOIN schedules s ON t.schedule_id = s.id
            LEFT JOIN run_stats rs ON rs.run_id = r.id
            {where_sql}
            ORDER BY {order_by}
            LIMIT :page_limit OFFSET :page_offset
        """),
        params,
    ).all()

    items: list[dict[str, object]] = []
    for row in rows:
        status = "completed" if row.completed_at is not None else "active"
        resolved = int(row.resolved_count)
        first_solved = int(row.first_solved_count)
        accuracy_pct: float | None = (
            round(first_solved / resolved * 100, 1) if resolved > 0 else None
        )
        items.append({
            "runId": int(row.run_id),
            "runIndex": int(row.run_index),
            "user": user_ref_from_row(
                int(row.user_id), row.display_name, row.avatar_url,
                row.last_seen_at, row.country_code,
            ),
            "scheduleId": int(row.schedule_id),
            "scheduleName": row.schedule_name,
            "status": status,
            "totalItems": int(row.total_items),
            "firstSolvedCount": first_solved,
            "resolvedCount": resolved,
            "accuracyPct": accuracy_pct,
            "startedAt": row.started_at.isoformat(),
        })

    return {"items": items, "total": total}


def get_subset(subset_id: int, user_id: int) -> tuple[Subset, User]:
    subset = _get_viewable_subset(subset_id, user_id)
    owner = db.session.get(User, subset.user_id)
    if owner is None:
        raise NotFoundError("User not found", "The subset owner's account could not be found.")
    return subset, owner


def delete_subset(subset_id: int, user_id: int) -> None:
    subset = _get_owned_subset(subset_id, user_id)
    referenced = db.session.execute(
        sa.select(sa.literal(1)).where(Schedule.subset_id == subset_id).limit(1)
    ).first()
    if referenced is not None:
        raise ConflictError("Subset in use", "This subset is referenced by one or more schedules and cannot be deleted.")
    db.session.delete(subset)
    db.session.commit()


def _get_owned_subset(subset_id: int, user_id: int) -> Subset:
    subset = db.session.get(Subset, subset_id)
    if subset is None:
        raise NotFoundError("Subset not found", "The requested subset does not exist or has been deleted.")
    if subset.user_id != user_id:
        raise ForbiddenError("Access denied", "You do not have permission to perform this action.")
    return subset


def _get_viewable_subset(subset_id: int, user_id: int) -> Subset:
    subset = db.session.get(Subset, subset_id)
    if subset is None:
        raise NotFoundError("Subset not found", "The requested subset does not exist or has been deleted.")
    if subset.user_id != user_id and subset.locked_at is None:
        raise ForbiddenError("Access denied", "You do not have permission to perform this action.")
    return subset
