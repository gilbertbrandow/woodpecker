
from sqlalchemy import exists, func, select
from sqlalchemy.orm import selectinload

from app.extensions import db
from app.models.opening import Opening
from app.models.scraped_positional_difficulty import ScrapedPositionalDifficulty
from app.models.scraped_positional_puzzle import (
    ScrapedPositionalPuzzle,
    scraped_positional_theme_links,
)
from app.models.scraped_positional_theme import ScrapedPositionalTheme
from app.models.source_import_run import (
    ScrapedPositionalSourceRunMetadata,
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
    multi,
    orm_sort,
    set_filter,
)
from app.table_query import FilterList, SetFilter


def _serialize_puzzle(p: ScrapedPositionalPuzzle) -> dict:
    game = p.game
    d = p.difficulty
    fen_parts = p.fen.split()
    ply = _ply_from_fen(p.fen)
    analysis_url = lichess_analysis_url(
        game.lichess_id if game else None,
        p.fen,
        ply,
        player_is_white=len(fen_parts) > 1 and fen_parts[1] == "w",
    )
    if d.min_rating is not None and d.max_rating is not None:
        rating_display: str | None = f"{d.min_rating}–{d.max_rating}"
    elif d.label:
        rating_display = d.label
    else:
        rating_display = None
    return {
        "internalId": p.internal_id,
        "analysisUrl": analysis_url,
        "trainingUrl": None,
        "ratingDisplay": rating_display,
        "difficulty": {
            "value": d.value,
            "label": d.label,
            "minRating": d.min_rating,
            "maxRating": d.max_rating,
        },
        "themes": [{"name": th.name, "displayName": th.display_name} for th in p.themes],
        "opening": (
            {"name": p.opening.name, "displayName": p.opening.display_name, "eco": p.opening.eco}
            if p.opening
            else None
        ),
    }


def _scraped_theme_subq(names: list[str]) -> OrmQuery:
    return (
        select(scraped_positional_theme_links.c.positional_puzzle_id)
        .join(
            ScrapedPositionalTheme,
            ScrapedPositionalTheme.id == scraped_positional_theme_links.c.positional_theme_id,
        )
        .where(
            scraped_positional_theme_links.c.positional_puzzle_id == ScrapedPositionalPuzzle.id,
            ScrapedPositionalTheme.name.in_(names),
        )
    )


def _apply_theme(stmt: OrmQuery, theme: SetFilter, key: str) -> OrmQuery:
    names = theme.str_values
    if theme.op == "overlaps":
        return stmt.where(exists(_scraped_theme_subq(names)))
    if theme.op == "disjoint":
        return stmt.where(~exists(_scraped_theme_subq(names)))
    if theme.op == "superset":
        for name in names:
            stmt = stmt.where(exists(_scraped_theme_subq([name])))
        return stmt
    return stmt.where(
        ~exists(
            select(scraped_positional_theme_links.c.positional_puzzle_id)
            .join(
                ScrapedPositionalTheme,
                ScrapedPositionalTheme.id == scraped_positional_theme_links.c.positional_theme_id,
            )
            .where(
                scraped_positional_theme_links.c.positional_puzzle_id == ScrapedPositionalPuzzle.id,
                ScrapedPositionalTheme.name.notin_(names),
            )
        )
    )


def _apply_difficulty(stmt: OrmQuery, difficulty: FilterList, key: str) -> OrmQuery:
    difficulty_ids = select(ScrapedPositionalDifficulty.id).where(
        ScrapedPositionalDifficulty.value.in_(difficulty.int_values)
    )
    if difficulty.op == "is_not":
        return stmt.where(ScrapedPositionalPuzzle.difficulty_id.not_in(difficulty_ids))
    return stmt.where(ScrapedPositionalPuzzle.difficulty_id.in_(difficulty_ids))


def _apply_opening(stmt: OrmQuery, opening: FilterList, key: str) -> OrmQuery:
    has_opening = exists(
        select(Opening.id).where(
            Opening.id == ScrapedPositionalPuzzle.opening_id,
            Opening.name.in_(opening.str_values),
        )
    )
    return stmt.where(~has_opening if opening.op == "is_not" else has_opening)


SCRAPED_POSITIONAL_TABLE: TableContract[OrmQuery] = TableContract(
    name="scrapedPositionalItems",
    path="/sources/scraped-positional/items",
    filters={
        "difficulty": multi(None, apply=_apply_difficulty, value_type="int"),
        "theme": set_filter(apply=_apply_theme, value_type="str"),
        "opening": entity(apply=_apply_opening, value_type="str"),
    },
    sorts={"id": orm_sort(ScrapedPositionalPuzzle.id)},
    default_sort=("id", "asc"),
)


def list_items(tq: TableQuery[OrmQuery]) -> dict[str, object]:
    paginator = tq.paginator
    stmt = tq.apply(select(ScrapedPositionalPuzzle))
    total: int = db.session.execute(
        select(func.count()).select_from(stmt.order_by(None).subquery())
    ).scalar_one()

    puzzles = list(
        db.session.execute(
            stmt.options(
                selectinload(ScrapedPositionalPuzzle.difficulty),
                selectinload(ScrapedPositionalPuzzle.themes),
                selectinload(ScrapedPositionalPuzzle.opening),
                selectinload(ScrapedPositionalPuzzle.game),
            )
            .limit(paginator.page_size)
            .offset((paginator.page - 1) * paginator.page_size)
        ).scalars()
    )

    total_pages = max(1, (total + paginator.page_size - 1) // paginator.page_size)

    return {
        "items": [_serialize_puzzle(p) for p in puzzles],
        "page": paginator.page,
        "pageSize": paginator.page_size,
        "totalPages": total_pages,
        "total": total,
    }


def get_latest_source_run_metadata() -> dict | None:
    row = db.session.execute(
        select(ScrapedPositionalSourceRunMetadata)
        .join(
            SourceImportRun,
            SourceImportRun.id == ScrapedPositionalSourceRunMetadata.source_import_run_id,
        )
        .where(
            SourceImportRun.source == SourceImportSource.SCRAPED_POSITIONAL,
            SourceImportRun.status == SourceImportStatus.SUCCEEDED,
        )
        .order_by(SourceImportRun.finished_at.desc())
        .limit(1)
    ).scalar_one_or_none()

    if row is None:
        return None

    difficulty_rows = list(
        db.session.execute(
            select(ScrapedPositionalDifficulty).order_by(ScrapedPositionalDifficulty.value)
        ).scalars()
    )
    difficulty_counts = [
        {
            "value": d.value,
            "label": d.label,
            "description": d.description,
            "minRating": d.min_rating,
            "maxRating": d.max_rating,
            "count": int(row.difficulty_counts_json.get(str(d.value), 0)),
        }
        for d in difficulty_rows
    ]

    top_theme_items = sorted(
        row.theme_counts_json.items(), key=lambda x: x[1], reverse=True
    )[:13]
    top_theme_names = [name for name, _ in top_theme_items]
    theme_rows = (
        list(
            db.session.execute(
                select(ScrapedPositionalTheme).where(ScrapedPositionalTheme.name.in_(top_theme_names))
            ).scalars()
        )
        if top_theme_names
        else []
    )
    theme_meta = {r.name: (r.display_name, r.description) for r in theme_rows}
    themes = [
        {
            "name": name,
            "displayName": theme_meta.get(name, (name, ""))[0] or name,
            "description": theme_meta.get(name, ("", ""))[1] or "",
            "count": int(count),
        }
        for name, count in top_theme_items
    ]

    return {
        "totalPositionalAfterRun": row.total_positional_after_run,
        "difficultyCounts": difficulty_counts,
        "themes": themes,
        "generatedAt": row.generated_at.isoformat(),
    }
