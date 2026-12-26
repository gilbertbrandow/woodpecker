
from sqlalchemy import exists, func, select
from sqlalchemy.orm import selectinload

from app.extensions import db
from app.models.lichess_tactic import (
    LichessTactic,
    lichess_tactic_openings,
    lichess_tactic_theme_links,
)
from app.models.lichess_tactic_theme import LichessTacticTheme
from app.models.opening import Opening
from app.models.source_import_run import (
    LichessTacticsSourceRunMetadata,
    SourceImportRun,
    SourceImportSource,
    SourceImportStatus,
)
from app.services.training_item_content import _ply_from_fen, lichess_analysis_url
from app.table_contract import (
    OrmQuery,
    TableContract,
    TableQuery,
    entity,
    orm_column,
    orm_sort,
    range_filter,
    set_filter,
)
from app.table_query import FilterList, SetFilter

TOP_THEMES_LIMIT = 25


def _serialize_tactic(t: LichessTactic) -> dict:
    game = t.game
    fen_parts = t.fen.split()
    ply = _ply_from_fen(t.fen) + 1  # +1: tactic FEN is before opponent's setup move
    analysis_url = lichess_analysis_url(
        game.lichess_id if game else None,
        t.fen,
        ply,
        player_is_white=len(fen_parts) > 1 and fen_parts[1] == "b",
    )
    return {
        "puzzleId": t.puzzle_id,
        "rating": t.rating,
        "popularity": t.popularity,
        "nbPlays": t.nb_plays,
        "analysisUrl": analysis_url,
        "trainingUrl": f"https://lichess.org/training/{t.puzzle_id}",
        "ratingDisplay": str(t.rating),
        "themes": [{"name": th.name, "displayName": th.display_name} for th in t.themes],
        "opening": (
            {"name": t.openings[-1].name, "displayName": t.openings[-1].display_name, "eco": t.openings[-1].eco}
            if t.openings else None
        ),
    }


def _lichess_theme_subq(names: list[str]) -> OrmQuery:
    return (
        select(lichess_tactic_theme_links.c.lichess_tactic_id)
        .join(LichessTacticTheme, LichessTacticTheme.id == lichess_tactic_theme_links.c.lichess_tactic_theme_id)
        .where(
            lichess_tactic_theme_links.c.lichess_tactic_id == LichessTactic.id,
            LichessTacticTheme.name.in_(names),
        )
    )


def _apply_theme(stmt: OrmQuery, theme: SetFilter, key: str) -> OrmQuery:
    names = theme.str_values
    if theme.op == "overlaps":
        return stmt.where(exists(_lichess_theme_subq(names)))
    if theme.op == "disjoint":
        return stmt.where(~exists(_lichess_theme_subq(names)))
    if theme.op == "superset":
        for name in names:
            stmt = stmt.where(exists(_lichess_theme_subq([name])))
        return stmt
    return stmt.where(
        ~exists(
            select(lichess_tactic_theme_links.c.lichess_tactic_id)
            .join(LichessTacticTheme, LichessTacticTheme.id == lichess_tactic_theme_links.c.lichess_tactic_theme_id)
            .where(
                lichess_tactic_theme_links.c.lichess_tactic_id == LichessTactic.id,
                LichessTacticTheme.name.notin_(names),
            )
        )
    )


def _apply_opening(stmt: OrmQuery, opening: FilterList, key: str) -> OrmQuery:
    has_opening = exists(
        select(lichess_tactic_openings.c.lichess_tactic_id)
        .join(Opening, Opening.id == lichess_tactic_openings.c.opening_id)
        .where(
            lichess_tactic_openings.c.lichess_tactic_id == LichessTactic.id,
            Opening.name.in_(opening.str_values),
        )
    )
    return stmt.where(~has_opening if opening.op == "is_not" else has_opening)


LICHESS_TACTICS_TABLE: TableContract[OrmQuery] = TableContract(
    name="lichessTacticsItems",
    path="/sources/lichess-tactics/items",
    filters={
        "rating": range_filter(apply=orm_column(LichessTactic.rating)),
        "theme": set_filter(apply=_apply_theme, value_type="str"),
        "opening": entity(apply=_apply_opening, value_type="str"),
    },
    sorts={"rating": orm_sort(LichessTactic.rating)},
    default_sort=("rating", "asc"),
)


def list_items(tq: TableQuery[OrmQuery]) -> dict[str, object]:
    paginator = tq.paginator
    stmt = tq.apply(select(LichessTactic))
    total: int = db.session.execute(
        select(func.count()).select_from(stmt.order_by(None).subquery())
    ).scalar_one()

    tactics = list(
        db.session.execute(
            stmt.order_by(LichessTactic.id)
            .options(
                selectinload(LichessTactic.themes),
                selectinload(LichessTactic.openings),
                selectinload(LichessTactic.game),
            )
            .limit(paginator.page_size)
            .offset((paginator.page - 1) * paginator.page_size)
        ).scalars()
    )

    total_pages = max(1, (total + paginator.page_size - 1) // paginator.page_size)

    return {
        "puzzles": [_serialize_tactic(t) for t in tactics],
        "page": paginator.page,
        "pageSize": paginator.page_size,
        "totalPages": total_pages,
        "total": total,
    }


def get_latest_source_run_metadata() -> dict | None:
    """Aggregate precomputed metadata across all succeeded Lichess tactics import runs.

    Each metadata row captures only the tactics imported in that specific run.
    This function merges all rows to produce a complete picture of the source.

    Aggregation is safe because Lichess tactics imports are append-only and idempotent:
    existing tactics are skipped, so each tactic belongs to exactly one run.
    Summing per-run counts therefore equals the global total without double-counting.
    If a future source import is not append-only, this aggregation strategy must be revisited.
    """
    rows = list(
        db.session.execute(
            select(LichessTacticsSourceRunMetadata)
            .join(
                SourceImportRun,
                SourceImportRun.id == LichessTacticsSourceRunMetadata.source_import_run_id,
            )
            .where(
                SourceImportRun.source == SourceImportSource.LICHESS_TACTICS,
                SourceImportRun.status == SourceImportStatus.SUCCEEDED,
            )
            .order_by(SourceImportRun.finished_at.desc())
        ).scalars()
    )

    if not rows:
        return None

    latest = rows[0]

    imported_count = sum(r.imported_count for r in rows)
    tactics_with_themes = sum(r.tactics_with_themes_count for r in rows)
    tactics_with_openings = sum(r.tactics_with_openings_count for r in rows)

    non_empty = [r for r in rows if r.imported_count > 0]
    min_rating = min((r.min_rating for r in non_empty), default=0)
    max_rating = max((r.max_rating for r in non_empty), default=0)

    weighted_sum = sum(r.average_rating * r.imported_count for r in non_empty if r.average_rating is not None)
    weighted_denom = sum(r.imported_count for r in non_empty if r.average_rating is not None)
    average_rating = int(weighted_sum / weighted_denom) if weighted_denom > 0 else None

    rating_bucket_counts: dict[str, int] = {}
    theme_counts: dict[str, int] = {}
    opening_counts: dict[str, int] = {}
    for r in rows:
        for k, v in (r.rating_bucket_counts_json or {}).items():
            rating_bucket_counts[k] = rating_bucket_counts.get(k, 0) + int(v)
        for k, v in (r.theme_counts_json or {}).items():
            theme_counts[k] = theme_counts.get(k, 0) + int(v)
        for k, v in (r.opening_counts_json or {}).items():
            opening_counts[k] = opening_counts.get(k, 0) + int(v)

    # Sort by count descending and take the top N before enriching — keeps the DB lookup bounded.
    top_theme_name_counts = sorted(theme_counts.items(), key=lambda x: x[1], reverse=True)[:TOP_THEMES_LIMIT]

    top_names = [name for name, _ in top_theme_name_counts]
    theme_rows = list(
        db.session.execute(
            select(LichessTacticTheme).where(LichessTacticTheme.name.in_(top_names))
        ).scalars()
    ) if top_names else []
    theme_meta = {r.name: (r.display_name, r.description) for r in theme_rows}

    themes = [
        {
            "name": name,
            "displayName": theme_meta.get(name, (name, ""))[0] or name,
            "description": theme_meta.get(name, ("", ""))[1] or "",
            "count": count,
        }
        for name, count in top_theme_name_counts
    ]

    return {
        "latestSourceImportRunId": latest.source_import_run_id,
        "importedCount": imported_count,
        "totalTacticsAfterRun": latest.total_tactics_after_run,
        "tacticsWithThemesCount": tactics_with_themes,
        "tacticsWithOpeningsCount": tactics_with_openings,
        "minRating": min_rating,
        "maxRating": max_rating,
        "averageRating": average_rating,
        "ratingBucketCounts": rating_bucket_counts,
        "themes": themes,
        "openingCounts": opening_counts,
        "generatedAt": latest.generated_at.isoformat(),
    }
