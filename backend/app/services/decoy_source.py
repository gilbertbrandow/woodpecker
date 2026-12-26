
from sqlalchemy import func, or_, select
from sqlalchemy.orm import selectinload

from app.extensions import db
from app.models.decoy_puzzle import DecoyPuzzle
from app.models.game import SourceGame
from app.models.opening import Opening
from app.models.source_import_run import (
    DecoySourceRunMetadata,
    SourceImportRun,
    SourceImportSource,
    SourceImportStatus,
)
from app.services.training_item_content import _serialize_game, lichess_analysis_url
from app.table_contract import OrmQuery, TableContract, TableQuery, entity, orm_sort
from app.table_query import FilterList


def _serialize_puzzle(dp: DecoyPuzzle) -> dict:
    game = dp.game
    opening = game.opening if game else None
    fen_parts = dp.fen.split()
    analysis_url = lichess_analysis_url(
        game.lichess_id if game else None,
        dp.fen,
        dp.move_number,
        player_is_white=len(fen_parts) > 1 and fen_parts[1] == "b",
    )
    return {
        "id": dp.id,
        "fen": dp.fen,
        "acceptedMoves": dp.accepted_moves,
        "bestCp": dp.best_cp,
        "depth": dp.depth,
        "moveNumber": dp.move_number,
        "analysisUrl": analysis_url,
        "opening": (
            {"name": opening.name, "displayName": opening.display_name, "eco": opening.eco}
            if opening else None
        ),
        "game": _serialize_game(game) if game else None,
    }


def _apply_opening(stmt: OrmQuery, opening: FilterList, key: str) -> OrmQuery:
    opening_ids = select(Opening.id).where(Opening.name.in_(opening.str_values))
    if opening.op == "is_not":
        return stmt.where(
            or_(SourceGame.opening_id.is_(None), SourceGame.opening_id.not_in(opening_ids))
        )
    return stmt.where(SourceGame.opening_id.in_(opening_ids))


DECOY_TABLE: TableContract[OrmQuery] = TableContract(
    name="decoyItems",
    path="/sources/decoys/items",
    filters={"opening": entity(apply=_apply_opening, value_type="str")},
    sorts={"id": orm_sort(DecoyPuzzle.id)},
    default_sort=("id", "asc"),
)


def list_items(tq: TableQuery[OrmQuery]) -> dict[str, object]:
    paginator = tq.paginator
    stmt = tq.apply(
        select(DecoyPuzzle).join(SourceGame, SourceGame.id == DecoyPuzzle.game_id, isouter=True)
    )
    total: int = db.session.execute(
        select(func.count()).select_from(stmt.order_by(None).subquery())
    ).scalar_one()

    puzzles = list(
        db.session.execute(
            stmt.options(
                selectinload(DecoyPuzzle.game).selectinload(SourceGame.opening),
            )
            .limit(paginator.page_size)
            .offset((paginator.page - 1) * paginator.page_size)
        ).scalars()
    )

    total_pages = max(1, (total + paginator.page_size - 1) // paginator.page_size)

    return {
        "puzzles": [_serialize_puzzle(p) for p in puzzles],
        "page": paginator.page,
        "pageSize": paginator.page_size,
        "totalPages": total_pages,
        "total": total,
    }


def get_latest_source_run_metadata() -> dict | None:
    row = db.session.execute(
        select(DecoySourceRunMetadata)
        .join(
            SourceImportRun,
            SourceImportRun.id == DecoySourceRunMetadata.source_import_run_id,
        )
        .where(
            SourceImportRun.source == SourceImportSource.DECOY,
            SourceImportRun.status == SourceImportStatus.SUCCEEDED,
        )
        .order_by(SourceImportRun.finished_at.desc())
        .limit(1)
    ).scalar_one_or_none()

    if row is None:
        return None

    top_openings = sorted(
        ((k, v) for k, v in row.opening_counts_json.items() if k != "Unknown"),
        key=lambda x: x[1],
        reverse=True,
    )[:15]

    return {
        "totalDecoysAfterRun": row.total_decoys_after_run,
        "importedCount": row.imported_count,
        "topOpenings": [
            {"displayName": display_name, "count": int(count)}
            for display_name, count in top_openings
        ],
        "generatedAt": row.generated_at.isoformat(),
    }
