from sqlalchemy import case, func, select

from app.extensions import db
from app.models.source_import_run import (
    SourceImportRun,
    SourceImportSource,
    SourceImportStatus,
)
from app.models.training_item import (
    TRAINING_ITEM_SOURCE_ORDER,
    TrainingItem,
    TrainingItemSource,
)

_TRAINING_TO_IMPORT_SOURCE: dict[TrainingItemSource, SourceImportSource] = {
    TrainingItemSource.LICHESS_TACTIC: SourceImportSource.LICHESS_TACTICS,
    TrainingItemSource.SCRAPED_POSITIONAL: SourceImportSource.SCRAPED_POSITIONAL,
    TrainingItemSource.DECOY: SourceImportSource.DECOY,
}


def list_sources() -> list[dict]:
    import_rows = db.session.execute(
        select(
            SourceImportRun.source,
            func.min(SourceImportRun.started_at).label("first_imported"),
            func.max(
                case(
                    (SourceImportRun.status == SourceImportStatus.SUCCEEDED, SourceImportRun.finished_at),
                    else_=None,
                )
            ).label("last_synced"),
        ).group_by(SourceImportRun.source)
    ).all()

    import_map = {row.source: row for row in import_rows}

    count_rows = db.session.execute(
        select(
            TrainingItem.source_type,
            func.count(TrainingItem.id).label("count"),
        ).group_by(TrainingItem.source_type)
    ).all()

    count_map = {row.source_type: row.count for row in count_rows}

    result = []
    for training_source in TRAINING_ITEM_SOURCE_ORDER:
        stats = import_map.get(_TRAINING_TO_IMPORT_SOURCE[training_source])
        result.append({
            "sourceType": training_source.value,
            "puzzleCount": count_map.get(training_source, 0),
            "firstImported": stats.first_imported.isoformat() if stats and stats.first_imported else None,
            "lastSynced": stats.last_synced.isoformat() if stats and stats.last_synced else None,
        })

    return result
