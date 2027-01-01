from datetime import UTC, datetime

import sqlalchemy as sa
from sqlalchemy.orm import aliased

from app.exceptions import ConflictError, ForbiddenError, NotFoundError, ValidationError
from app.extensions import db
from app.models.run import Run, RunGoal, RunTrainingItem, TrainingAttempt
from app.models.schedule import Schedule
from app.models.subset import Subset
from app.models.training import Training
from app.models.user import User
from app.services.active_run import ensure_no_active_run_elsewhere
from app.services.run_goals import get_run_goal, list_run_goals
from app.services.schedule_config import RunDefinition, ScheduleConfig
from app.services.subset_size import training_puzzle_count
from app.services.training_state import compute_training_state
from app.services.user_ref import user_ref, user_ref_from_row
from app.table_contract import (
    SqlQuery,
    TableContract,
    TableQuery,
    date_filter,
    entity,
    multi,
    sql_column,
    sql_search,
    sql_sort,
)
from app.table_query import FilterList


def _get_training(training_id: int) -> Training:
    training = db.session.get(Training, training_id)
    if training is None:
        raise NotFoundError("Training not found", "The requested training does not exist.")
    return training


def _get_owned_training(training_id: int, user_id: int) -> Training:
    training = _get_training(training_id)
    if training.user_id != user_id:
        raise ForbiddenError("Access denied", "You do not have permission to perform this action.")
    return training


def training_full_dict(training: Training) -> dict[str, object]:
    creator_alias = aliased(User)
    owner_alias = aliased(User)
    row = db.session.execute(
        sa.select(Schedule, Subset, creator_alias, owner_alias)
        .join(Subset, Schedule.subset_id == Subset.id)
        .join(creator_alias, Schedule.user_id == creator_alias.id)
        .join(owner_alias, owner_alias.id == training.user_id)
        .where(Schedule.id == training.schedule_id)
    ).first()
    if row is None:
        raise NotFoundError("Schedule not found", "The requested schedule does not exist or has been deleted.")
    schedule, subset, creator, owner = row

    if not isinstance(schedule.config, dict):
        raise NotFoundError("Schedule not configured", "This schedule does not have a configuration set.")
    schedule_cfg = ScheduleConfig.from_dict(schedule.config)
    run_count = len(schedule_cfg.runs)
    puzzle_order = schedule_cfg.puzzle_order
    total_hours = schedule_cfg.total_hours

    puzzle_count = training_puzzle_count(subset)

    runs = db.session.scalars(
        sa.select(Run)
        .where(Run.training_id == training.id)
        .order_by(Run.run_index)
    ).all()
    run_targets: list[dict[str, object]] = [
        {
            "runIndex": g.run_index,
            "targetAccuracy": g.target_accuracy,
            "targetMinSolveSeconds": g.target_min_solve_seconds,
            "targetMaxSolveSeconds": g.target_max_solve_seconds,
        }
        for g in list_run_goals(training.id)
        if g.target_accuracy is not None or g.target_max_solve_seconds is not None
    ]

    if training.aborted_at is not None:
        status = "aborted"
    elif training.completed_at is not None:
        status = "completed"
    else:
        status = "in_progress" if runs else "not_started"

    return {
        "id": training.id,
        "scheduleId": training.schedule_id,
        "status": status,
        "startedAt": training.started_at.isoformat(),
        "completedAt": training.completed_at.isoformat() if training.completed_at else None,
        "abortedAt": training.aborted_at.isoformat() if training.aborted_at else None,
        "owner": user_ref(owner),
        "runTargets": run_targets,
        "schedule": {
            "id": schedule.id,
            "name": schedule.name,
            "description": schedule.description,
            "status": schedule.status,
            "totalHours": total_hours,
            "runCount": run_count,
            "runs": [{"target_hours": r.target_hours, "break_after_hours": r.break_after_hours} for r in schedule_cfg.runs],
            "puzzleOrder": puzzle_order,
            "createdBy": user_ref(creator),
            "subset": {
                "id": subset.id,
                "name": subset.name,
                "puzzleCount": puzzle_count,
            },
        },
    }


def get_cross_run_item_refs(
    training_id: int,
    training_item_id: int,
    user_id: int,
) -> list[dict[str, object]]:
    _get_owned_training(training_id, user_id)

    rows = db.session.execute(
        sa.select(
            RunTrainingItem.id.label("run_training_item_id"),
            Run.id.label("run_id"),
            Run.run_index,
            sa.exists()
            .where(TrainingAttempt.run_training_item_id == RunTrainingItem.id)
            .label("has_attempts"),
        )
        .join(Run, Run.id == RunTrainingItem.run_id)
        .where(
            Run.training_id == training_id,
            RunTrainingItem.training_item_id == training_item_id,
        )
        .order_by(Run.run_index)
    ).all()

    return [
        {
            "runId": int(row.run_id),
            "runIndex": int(row.run_index),
            "runTrainingItemId": int(row.run_training_item_id),
            "hasAttempts": bool(row.has_attempts),
        }
        for row in rows
    ]


def create_training(user_id: int, schedule_id: int) -> Training:
    schedule = db.session.get(Schedule, schedule_id)
    if schedule is None:
        raise NotFoundError("Schedule not found", "The requested schedule does not exist or has been deleted.")
    if schedule.locked_at is None:
        raise ValidationError("Schedule not ready", "The schedule must be locked before you can enrol in it.")

    existing = db.session.scalar(
        sa.select(Training).where(
            Training.schedule_id == schedule_id,
            Training.user_id == user_id,
            Training.aborted_at.is_(None),
            Training.completed_at.is_(None),
        )
    )
    if existing is not None:
        raise ConflictError("Already enrolled", "You are already enrolled in this schedule.")
    ensure_no_active_run_elsewhere(user_id)

    training = Training(
        user_id=user_id,
        schedule_id=schedule_id,
    )
    db.session.add(training)
    db.session.commit()
    return training


def get_training(training_id: int) -> Training:
    training = db.session.get(Training, training_id)
    if training is None:
        raise NotFoundError("Training not found", "The requested training does not exist.")
    return training


def list_my_trainings(user_id: int, tz_str: str = "UTC") -> list[dict[str, object]]:
    rows = db.session.execute(
        sa.text("""
            SELECT t.id, t.schedule_id,
                   t.started_at, t.completed_at, t.aborted_at,
                   s.name AS schedule_name, s.subset_id, s.config,
                   CASE
                     WHEN t.aborted_at IS NOT NULL THEN 'aborted'
                     WHEN t.completed_at IS NOT NULL THEN 'completed'
                     WHEN EXISTS (SELECT 1 FROM runs r WHERE r.training_id = t.id) THEN 'in_progress'
                     ELSE 'not_started'
                   END AS status,
                   (
                       SELECT COUNT(*)
                       FROM subset_training_items sp
                       WHERE sp.subset_id = s.subset_id
                   ) AS subset_puzzle_count,
                   (
                       SELECT COUNT(rp.id)
                       FROM runs r
                       JOIN run_training_items rp ON rp.run_id = r.id
                       WHERE r.training_id = t.id
                         AND EXISTS (
                             SELECT 1 FROM training_attempts pa
                             WHERE pa.run_training_item_id = rp.id
                         )
                         AND NOT EXISTS (
                             SELECT 1 FROM training_attempts pa
                             WHERE pa.run_training_item_id = rp.id
                               AND pa.status = 'in_progress'
                         )
                   ) AS completed_puzzles
            FROM trainings t
            JOIN schedules s ON s.id = t.schedule_id
            WHERE t.user_id = :uid
            ORDER BY t.started_at DESC
        """),
        {"uid": user_id},
    ).all()

    now = datetime.now(UTC)
    result: list[dict[str, object]] = []
    for row in rows:
        schedule_cfg: ScheduleConfig | None = None
        total_runs = 0
        if isinstance(row.config, dict):
            schedule_cfg = ScheduleConfig.from_dict(row.config)
            total_runs = len(schedule_cfg.runs)

        training_obj = Training(
            id=row.id,
            user_id=user_id,
            schedule_id=row.schedule_id,
            started_at=row.started_at,
            completed_at=row.completed_at,
            aborted_at=row.aborted_at,
        )

        training_state: dict[str, object] = {"state": "not_started", "nextRunIndex": 0, "totalRuns": total_runs}
        if schedule_cfg is not None:
            runs_for_training = list(
                db.session.scalars(
                    sa.select(Run).where(Run.training_id == row.id)
                ).all()
            )
            completed_runs = [r for r in runs_for_training if r.completed_at is not None and r.aborted_at is None]
            active_run = next(
                (r for r in runs_for_training if r.completed_at is None and r.aborted_at is None),
                None,
            )
            training_state = compute_training_state(
                completed_runs=completed_runs,
                active_run=active_run,
                schedule_cfg=schedule_cfg,
                training=training_obj,
                now=now,
                tz_str=tz_str,
            )

        result.append({
            "id": row.id,
            "scheduleId": row.schedule_id,
            "scheduleName": row.schedule_name,
            "subsetId": row.subset_id,
            "status": row.status,
            "totalRuns": total_runs,
            "completedPuzzles": row.completed_puzzles,
            "totalPuzzles": row.subset_puzzle_count * total_runs,
            "startedAt": row.started_at.isoformat(),
            "completedAt": row.completed_at.isoformat() if row.completed_at else None,
            "abortedAt": row.aborted_at.isoformat() if row.aborted_at else None,
            "trainingState": training_state,
        })
    return result


def set_run_target(
    training_id: int,
    user_id: int,
    run_index: int,
    target_accuracy: float | None,
    target_min_solve_seconds: int | None,
    target_max_solve_seconds: int | None,
) -> RunGoal:
    training = _get_owned_training(training_id, user_id)

    if target_accuracy is not None and not (0.0 <= target_accuracy <= 100.0):
        raise ValidationError("Invalid target accuracy", "The target accuracy must be between 0 and 100.")
    if target_max_solve_seconds is not None and target_max_solve_seconds < 1:
        raise ValidationError("Invalid solve time", "The target maximum solve time must be at least 1 second.")
    if target_min_solve_seconds is not None:
        if target_max_solve_seconds is None:
            raise ValidationError("Invalid solve time", "A minimum solve time requires a maximum solve time to be set.")
        if target_min_solve_seconds < 1:
            raise ValidationError("Invalid solve time", "The target minimum solve time must be at least 1 second.")
        if target_min_solve_seconds >= target_max_solve_seconds:
            raise ValidationError("Invalid solve time", "The target minimum solve time must be less than the maximum.")

    if training.completed_at is not None or training.aborted_at is not None:
        raise ConflictError("Training already ended", "Goals can no longer change once a training has ended.")

    schedule = db.session.get(Schedule, training.schedule_id)
    if schedule is None or not isinstance(schedule.config, dict):
        raise NotFoundError("Schedule not configured", "This schedule does not have a configuration set.")
    if not 0 <= run_index < len(ScheduleConfig.from_dict(schedule.config).runs):
        raise NotFoundError("Run not found", "This training has no run with that number.")

    slot_runs = list(
        db.session.scalars(
            sa.select(Run)
            .where(Run.training_id == training_id, Run.run_index == run_index)
            .order_by(Run.id.desc())
        ).all()
    )
    if any(r.completed_at is not None for r in slot_runs):
        raise ConflictError("Run already ended", "Goals can no longer change once a run has ended.")

    goal = get_run_goal(training_id, run_index)
    if goal is None:
        goal = RunGoal(training_id=training_id, run_index=run_index)
        db.session.add(goal)
    goal.target_accuracy = target_accuracy
    goal.target_min_solve_seconds = target_min_solve_seconds
    goal.target_max_solve_seconds = target_max_solve_seconds

    if slot_runs:
        newest = slot_runs[0]
        newest.target_accuracy = target_accuracy
        newest.target_min_solve_seconds = target_min_solve_seconds
        newest.target_max_solve_seconds = target_max_solve_seconds

    db.session.commit()
    return goal


def abort_training(training_id: int, user_id: int) -> Training:
    training = _get_owned_training(training_id, user_id)
    if training.completed_at is not None or training.aborted_at is not None:
        raise ConflictError("Training already ended", "This training has already been completed or aborted.")
    now = datetime.now(UTC)
    training.aborted_at = now
    active_run = db.session.scalar(
        sa.select(Run).where(
            Run.training_id == training.id,
            Run.completed_at.is_(None),
            Run.aborted_at.is_(None),
        )
    )
    if active_run is not None:
        active_run.aborted_at = now
    db.session.commit()
    return training


# Statuses that can be filtered purely in SQL (mapped to WHERE clause fragments)
_SQL_FILTERABLE: dict[str, str] = {
    "not_started": (
        "t.aborted_at IS NULL AND t.completed_at IS NULL"
        " AND NOT EXISTS (SELECT 1 FROM runs r WHERE r.training_id = t.id)"
    ),
    "completed": "t.aborted_at IS NULL AND t.completed_at IS NOT NULL",
    "aborted": "t.aborted_at IS NOT NULL",
}

# SQL pre-filter for states that require Python computation to determine
_IN_PROGRESS_SQL = (
    "t.aborted_at IS NULL AND t.completed_at IS NULL"
    " AND EXISTS (SELECT 1 FROM runs r WHERE r.training_id = t.id)"
)

# Granular states that require computing trainingState in Python
_COMPUTED_STATES = frozenset({
    "active_run_overdue",
    "active_run_ahead",
    "active_run_on_track",
    "active_run_behind",
    "scheduled_break",
    "overdue_to_start_next_run",
})


_TRAINING_STATUSES: tuple[str, ...] = (
    "not_started",
    "active_run_on_track",
    "active_run_ahead",
    "active_run_behind",
    "active_run_overdue",
    "scheduled_break",
    "overdue_to_start_next_run",
    "completed",
    "aborted",
)


def _has_computed_status(value: FilterList) -> bool:
    return any(v in _COMPUTED_STATES for v in value.str_values)


def _training_status_sql(q: SqlQuery, value: FilterList, key: str) -> SqlQuery:
    sql_statuses = [s for s in value.str_values if s in _SQL_FILTERABLE]
    computed = _has_computed_status(value)
    if value.op == "is_not":
        if not computed and sql_statuses:
            q.conditions.append("NOT (" + " OR ".join(f"({_SQL_FILTERABLE[s]})" for s in sql_statuses) + ")")
        return q
    parts = [f"({_SQL_FILTERABLE[s]})" for s in sql_statuses]
    if computed:
        parts.append(f"({_IN_PROGRESS_SQL})")
    if parts:
        q.conditions.append("(" + " OR ".join(parts) + ")")
    return q


def _training_state(row: dict[str, object]) -> object:
    state = row["trainingState"]
    return state.get("state") if isinstance(state, dict) else None


def _training_status_rows(rows: list[dict[str, object]], value: FilterList) -> list[dict[str, object]]:
    if not _has_computed_status(value):
        return rows
    requested = set(value.str_values)
    if value.op == "is_not":
        return [r for r in rows if _training_state(r) not in requested]
    return [r for r in rows if _training_state(r) in requested]


TRAININGS_TABLE: TableContract[SqlQuery] = TableContract(
    name="trainings",
    path="/training/all",
    search=sql_search("s.name"),
    filters={
        "userId": entity(apply=sql_column("t.user_id")),
        "subsetId": entity(apply=sql_column("s.subset_id")),
        "scheduleId": entity(apply=sql_column("t.schedule_id")),
        "status": multi(_TRAINING_STATUSES, apply=_training_status_sql, rows=_training_status_rows),
        "startedAt": date_filter(apply=sql_column("DATE(t.started_at)")),
        "completedAt": date_filter(
            apply=sql_column("DATE(t.completed_at)"),
            ops=("after", "before", "between", "not_between", "set", "not_set"),
        ),
    },
    sorts={
        "progress": sql_sort(
            "base.completed_puzzles::float"
            " / NULLIF(base.subset_puzzle_count * COALESCE(jsonb_array_length(base.config->'runs'), 0), 0)"
        ),
        "schedule": sql_sort("base.schedule_name"),
        "subset": sql_sort("base.subset_name"),
        "startedAt": sql_sort("base.started_at"),
        "completedAt": sql_sort("base.completed_at"),
    },
    default_sort=("startedAt", "desc"),
    params={"tz": "str"},
)


def list_all_trainings(tq: TableQuery[SqlQuery]) -> dict[str, object]:
    paginator = tq.paginator
    tz_param = tq.param("tz")
    tz_str = tz_param if isinstance(tz_param, str) else "UTC"
    query = tq.apply(SqlQuery())
    params = query.params
    where = query.where
    status = tq.filter_value("status")
    needs_python_pagination = isinstance(status, FilterList) and _has_computed_status(status)

    select_sql = f"""
        SELECT * FROM (
        SELECT t.id, t.schedule_id, t.user_id,
               t.started_at, t.completed_at, t.aborted_at,
               s.name AS schedule_name, s.subset_id, s.config,
               sub.name AS subset_name,
               u.display_name, u.avatar_url, u.last_seen_at, u.country_code,
               CASE
                 WHEN t.aborted_at IS NOT NULL THEN 'aborted'
                 WHEN t.completed_at IS NOT NULL THEN 'completed'
                 WHEN EXISTS (SELECT 1 FROM runs r WHERE r.training_id = t.id) THEN 'in_progress'
                 ELSE 'not_started'
               END AS status,
               (
                   SELECT COUNT(*)
                   FROM subset_training_items sp
                   WHERE sp.subset_id = s.subset_id
               ) AS subset_puzzle_count,
               (
                   SELECT COUNT(rp.id)
                   FROM runs r
                   JOIN run_training_items rp ON rp.run_id = r.id
                   WHERE r.training_id = t.id
                     AND EXISTS (
                         SELECT 1 FROM training_attempts pa
                         WHERE pa.run_training_item_id = rp.id
                     )
                     AND NOT EXISTS (
                         SELECT 1 FROM training_attempts pa
                         WHERE pa.run_training_item_id = rp.id
                           AND pa.status = 'in_progress'
                     )
               ) AS completed_puzzles
        FROM trainings t
        JOIN schedules s ON s.id = t.schedule_id
        JOIN subsets sub ON sub.id = s.subset_id
        JOIN users u ON u.id = t.user_id
        {where}
        ) base
        ORDER BY {query.order_by}, base.id DESC
    """

    if needs_python_pagination:
        rows = db.session.execute(sa.text(select_sql), params).all()
        total = 0  # computed after Python filter below
    else:
        params.update(paginator.params)
        rows = db.session.execute(
            sa.text(select_sql + " LIMIT :page_limit OFFSET :page_offset"), params
        ).all()
        total = db.session.scalar(
            sa.text(f"""
                SELECT COUNT(*)
                FROM trainings t
                JOIN schedules s ON s.id = t.schedule_id
                JOIN users u ON u.id = t.user_id
                {where}
            """),
            {k: v for k, v in params.items() if k not in ("page_limit", "page_offset")},
        ) or 0

    now = datetime.now(UTC)

    # Batch-fetch all runs for the page in one query.
    training_ids = [row.id for row in rows]
    runs_by_training: dict[int, list[Run]] = {tid: [] for tid in training_ids}
    if training_ids:
        for run in db.session.scalars(
            sa.select(Run).where(Run.training_id.in_(training_ids))
        ).all():
            runs_by_training[run.training_id].append(run)

    # Identify the active run per training, then batch-fetch resolved/total
    # item counts for those runs in two queries instead of one per training.
    active_run_by_training: dict[int, Run | None] = {}
    active_run_ids: list[int] = []
    for tid, t_runs in runs_by_training.items():
        active = next(
            (r for r in t_runs if r.completed_at is None and r.aborted_at is None),
            None,
        )
        active_run_by_training[tid] = active
        if active is not None:
            active_run_ids.append(active.id)

    total_by_run: dict[int, int] = {}
    resolved_by_run: dict[int, int] = {}
    if active_run_ids:
        for r in db.session.execute(
            sa.select(RunTrainingItem.run_id, sa.func.count().label("total"))
            .where(RunTrainingItem.run_id.in_(active_run_ids))
            .group_by(RunTrainingItem.run_id)
        ).all():
            total_by_run[r.run_id] = r.total

        for r in db.session.execute(
            sa.select(RunTrainingItem.run_id, sa.func.count().label("resolved"))
            .where(
                RunTrainingItem.run_id.in_(active_run_ids),
                sa.exists(
                    sa.select(sa.literal(1)).where(
                        TrainingAttempt.run_training_item_id == RunTrainingItem.id,
                        TrainingAttempt.status != "in_progress",
                    )
                ),
                ~sa.exists(
                    sa.select(sa.literal(1)).where(
                        TrainingAttempt.run_training_item_id == RunTrainingItem.id,
                        TrainingAttempt.status == "in_progress",
                    )
                ),
            )
            .group_by(RunTrainingItem.run_id)
        ).all():
            resolved_by_run[r.run_id] = r.resolved

    items: list[dict[str, object]] = []
    for row in rows:
        schedule_cfg: ScheduleConfig | None = None
        total_runs = 0
        if isinstance(row.config, dict):
            schedule_cfg = ScheduleConfig.from_dict(row.config)
            total_runs = len(schedule_cfg.runs)

        training_state: dict[str, object] = {"state": "not_started", "nextRunIndex": 0, "totalRuns": total_runs}
        if schedule_cfg is not None:
            training_obj = Training(
                id=row.id,
                user_id=row.user_id,
                schedule_id=row.schedule_id,
                started_at=row.started_at,
                completed_at=row.completed_at,
                aborted_at=row.aborted_at,
            )
            t_runs = runs_by_training.get(row.id, [])
            completed_runs = [r for r in t_runs if r.completed_at is not None and r.aborted_at is None]
            active_run = active_run_by_training.get(row.id)
            training_state = compute_training_state(
                completed_runs=completed_runs,
                active_run=active_run,
                schedule_cfg=schedule_cfg,
                training=training_obj,
                now=now,
                tz_str=tz_str,
                active_resolved=resolved_by_run.get(active_run.id, 0) if active_run is not None else None,
                active_total_items=total_by_run.get(active_run.id, 0) if active_run is not None else None,
            )

        items.append({
            "id": row.id,
            "scheduleId": row.schedule_id,
            "scheduleName": row.schedule_name,
            "subsetId": row.subset_id,
            "subsetName": row.subset_name,
            "status": row.status,
            "totalRuns": total_runs,
            "completedPuzzles": row.completed_puzzles,
            "totalPuzzles": row.subset_puzzle_count * total_runs,
            "startedAt": row.started_at.isoformat(),
            "completedAt": row.completed_at.isoformat() if row.completed_at else None,
            "abortedAt": row.aborted_at.isoformat() if row.aborted_at else None,
            "trainingState": training_state,
            "user": user_ref_from_row(int(row.user_id), row.display_name, row.avatar_url, row.last_seen_at, row.country_code),
        })

    items = tq.apply_rows(items)
    if needs_python_pagination:
        total = len(items)
        start = (paginator.page - 1) * paginator.page_size
        items = items[start : start + paginator.page_size]

    return {"items": items, "total": total}


def training_status(training: Training) -> str:
    if training.aborted_at is not None:
        return "aborted"
    if training.completed_at is not None:
        return "completed"
    run_count = db.session.scalar(
        sa.select(sa.func.count()).where(Run.training_id == training.id)
    ) or 0
    return "in_progress" if run_count > 0 else "not_started"


def get_my_training_for_schedule(
    schedule_id: int, user_id: int
) -> Training | None:
    return db.session.scalar(
        sa.select(Training).where(
            Training.schedule_id == schedule_id,
            Training.user_id == user_id,
        )
    )


def get_schedule_participants(
    schedule_id: int, user_id: int
) -> dict[str, object]:
    my_training = get_my_training_for_schedule(schedule_id, user_id)
    if my_training is None:
        raise ForbiddenError("Not enrolled", "You must be enrolled in this schedule to perform this action.")

    rows = db.session.execute(
        sa.text("""
            SELECT t.id, t.user_id, t.started_at, u.display_name, u.avatar_url, u.last_seen_at, u.country_code
            FROM trainings t
            JOIN users u ON u.id = t.user_id
            WHERE t.schedule_id = :sid
            ORDER BY t.started_at ASC
        """),
        {"sid": schedule_id},
    ).all()

    participants: list[dict[str, object]] = [
        {
            **user_ref_from_row(int(row.user_id), row.display_name, row.avatar_url, row.last_seen_at, row.country_code),
            "id": row.id,
            "startedAt": row.started_at.isoformat(),
        }
        for row in rows
    ]
    return {"count": len(participants), "participants": participants}


def _ms(dt: datetime) -> int:
    return int(dt.timestamp() * 1000)


def _interpolate_anchors(anchors: list[dict[str, float]], time_ms: int) -> float | None:
    if not anchors:
        return None
    if time_ms <= anchors[0]["timeMs"]:
        return anchors[0]["value"]
    if time_ms >= anchors[-1]["timeMs"]:
        return anchors[-1]["value"]
    for i in range(len(anchors) - 1):
        a, b = anchors[i], anchors[i + 1]
        if a["timeMs"] <= time_ms <= b["timeMs"]:
            if b["timeMs"] == a["timeMs"]:
                return a["value"]
            ratio = (time_ms - a["timeMs"]) / (b["timeMs"] - a["timeMs"])
            return a["value"] + ratio * (b["value"] - a["value"])
    return None


def _build_expected_anchors_from(
    start_ms: int,
    start_value: float,
    run_defs: list[RunDefinition],
    puzzle_count: int,
) -> list[dict[str, float]]:
    anchors: list[dict[str, float]] = [{"timeMs": float(start_ms), "value": start_value}]
    cursor = start_ms
    cumulative = start_value
    for run_def in run_defs:
        run_end_ms = cursor + int(run_def.target_hours * 3_600_000)
        cumulative += puzzle_count
        anchors.append({"timeMs": float(run_end_ms), "value": cumulative})
        if run_def.break_after_hours > 0:
            break_end_ms = run_end_ms + int(run_def.break_after_hours * 3_600_000)
            anchors.append({"timeMs": float(break_end_ms), "value": cumulative})
            cursor = break_end_ms
        else:
            cursor = run_end_ms
    return anchors


def _load_training_context(
    training_id: int,
    user_id: int,
    require_owner: bool = True,
) -> tuple[Training, ScheduleConfig, int]:
    training = _get_owned_training(training_id, user_id) if require_owner else _get_training(training_id)
    schedule = db.session.get(Schedule, training.schedule_id)
    if schedule is None or not isinstance(schedule.config, dict):
        raise NotFoundError("Schedule not found", "The requested schedule does not exist.")
    subset = db.session.get(Subset, schedule.subset_id)
    if subset is None:
        raise NotFoundError("Subset not found", "The requested subset does not exist.")
    schedule_cfg = ScheduleConfig.from_dict(schedule.config)
    puzzle_count = training_puzzle_count(subset)
    return training, schedule_cfg, puzzle_count


_INTRA_RUN_ANCHORS = 10


def _get_run_resolve_times(run_ids: list[int], active_run_id: int | None) -> dict[int, list[int]]:
    """Return resolved-at timestamps (ms) per run, sorted ascending.

    For the active run, items that still have an in_progress attempt are excluded.
    """
    if not run_ids:
        return {}

    in_progress_sub = (
        sa.select(sa.literal(1))
        .where(
            TrainingAttempt.run_training_item_id == RunTrainingItem.id,
            TrainingAttempt.status == "in_progress",
        )
        .correlate(RunTrainingItem)
    )

    rows = db.session.execute(
        sa.select(RunTrainingItem.run_id, sa.func.max(TrainingAttempt.completed_at).label("resolved_at"))
        .join(TrainingAttempt, TrainingAttempt.run_training_item_id == RunTrainingItem.id)
        .where(
            RunTrainingItem.run_id.in_(run_ids),
            TrainingAttempt.status != "in_progress",
            sa.case(
                (RunTrainingItem.run_id == active_run_id, ~sa.exists(in_progress_sub)),
                else_=sa.true(),
            ),
        )
        .group_by(RunTrainingItem.run_id, RunTrainingItem.id)
        .order_by(RunTrainingItem.run_id, sa.text("resolved_at"))
    ).all()

    result: dict[int, list[int]] = {rid: [] for rid in run_ids}
    for run_id, resolved_at in rows:
        if resolved_at is not None:
            result[run_id].append(_ms(resolved_at))
    return result


def _sample_intra_run_anchors(times_ms: list[int], n: int) -> list[tuple[int, int]]:
    """Return up to n (time_ms, 1-based puzzle count) pairs, evenly spaced by count.

    The last entry always represents the final resolved puzzle so the sampled
    segment ends exactly where the run does (or where the active run stands now).
    """
    total = len(times_ms)
    if total == 0:
        return []
    if total <= n:
        return [(t, i + 1) for i, t in enumerate(times_ms)]
    step = total // n
    result = [(times_ms[step - 1 + i * step], step - 1 + i * step + 1) for i in range(n - 1)]
    result.append((times_ms[-1], total))
    return result


def _get_active_run_resolved(active_run: Run) -> tuple[int, int]:
    total_items = db.session.scalar(
        sa.select(sa.func.count()).where(RunTrainingItem.run_id == active_run.id)
    ) or 0
    resolved = db.session.scalar(
        sa.select(sa.func.count())
        .select_from(RunTrainingItem)
        .where(
            RunTrainingItem.run_id == active_run.id,
            sa.exists(
                sa.select(sa.literal(1)).where(
                    TrainingAttempt.run_training_item_id == RunTrainingItem.id,
                    TrainingAttempt.status != "in_progress",
                )
            ),
            ~sa.exists(
                sa.select(sa.literal(1)).where(
                    TrainingAttempt.run_training_item_id == RunTrainingItem.id,
                    TrainingAttempt.status == "in_progress",
                )
            ),
        )
    ) or 0
    return resolved, total_items


def get_training_progress(training_id: int, user_id: int) -> dict[str, object]:
    training, schedule_cfg, puzzle_count = _load_training_context(training_id, user_id, require_owner=False)

    now = datetime.now(UTC)
    now_ms = _ms(now)
    terminal_ms: int | None = (
        _ms(training.completed_at) if training.completed_at is not None
        else _ms(training.aborted_at) if training.aborted_at is not None
        else None
    )

    all_runs = list(
        db.session.scalars(
            sa.select(Run)
            .where(Run.training_id == training_id, Run.aborted_at.is_(None))
            .order_by(Run.run_index)
        ).all()
    )
    completed_runs = [r for r in all_runs if r.completed_at is not None]
    active_run = next((r for r in all_runs if r.completed_at is None), None)

    first_run = all_runs[0] if all_runs else None
    orig_start_ms = _ms(first_run.started_at) if first_run else now_ms

    original_anchors = _build_expected_anchors_from(orig_start_ms, 0.0, schedule_cfg.runs, puzzle_count)

    # Fetch per-puzzle resolve timestamps for all runs in one query; also used
    # to derive active_resolved so we avoid a separate COUNT round-trip.
    all_run_ids = [r.id for r in all_runs]
    active_run_id = active_run.id if active_run is not None else None
    resolve_times = _get_run_resolve_times(all_run_ids, active_run_id)

    active_resolved = len(resolve_times.get(active_run.id, [])) if active_run is not None else 0
    actual_at_now = len(completed_runs) * puzzle_count + active_resolved

    # Updated expected: anchored at the real current solve count at now_ms, then
    # projects forward using configured run durations from that point.
    updated_anchors: list[dict[str, float]] = []
    cursor_ms = orig_start_ms
    cumulative = 0.0
    completed_by_index = {r.run_index: r for r in completed_runs}
    last_anchor_is_break_end = False

    for i, run_def in enumerate(schedule_cfg.runs):
        completed = completed_by_index.get(i)
        is_active = active_run is not None and active_run.run_index == i

        if completed is not None:
            run_start_ms = _ms(completed.started_at)
            run_end_ms = _ms(completed.completed_at)  # type: ignore[arg-type]
            updated_anchors.append({"timeMs": float(run_start_ms), "value": cumulative})
            cumulative += puzzle_count
            updated_anchors.append({"timeMs": float(run_end_ms), "value": cumulative})
            if run_def.break_after_hours > 0:
                break_end = run_end_ms + int(run_def.break_after_hours * 3_600_000)
                updated_anchors.append({"timeMs": float(break_end), "value": cumulative})
                cursor_ms = break_end
                last_anchor_is_break_end = True
            else:
                cursor_ms = run_end_ms
                last_anchor_is_break_end = False
        elif is_active:
            assert active_run is not None
            run_start_actual = _ms(active_run.started_at)
            target_ms = int(run_def.target_hours * 3_600_000)
            remaining_puzzles = puzzle_count - active_resolved
            # If the user started early (before the scheduled break ended), remove the
            # stale break-end anchor so the anchor list stays in chronological order,
            # then add the actual run start so the flat break period ends at the right time.
            if run_start_actual < cursor_ms and last_anchor_is_break_end:
                updated_anchors.pop()
            if not updated_anchors or updated_anchors[-1]["timeMs"] != float(run_start_actual):
                updated_anchors.append({"timeMs": float(run_start_actual), "value": cumulative})
            run_end_ms = now_ms + int(remaining_puzzles * target_ms / puzzle_count) if puzzle_count > 0 else now_ms + target_ms
            run_end_ms = max(run_end_ms, now_ms + 1)
            # Anchor at the actual current position so the dotted line starts where the
            # actual area ends, then slope to completing remaining puzzles at the planned rate.
            updated_anchors.append({"timeMs": float(now_ms), "value": float(actual_at_now)})
            cumulative += puzzle_count
            updated_anchors.append({"timeMs": float(run_end_ms), "value": cumulative})
            if run_def.break_after_hours > 0:
                break_end = run_end_ms + int(run_def.break_after_hours * 3_600_000)
                updated_anchors.append({"timeMs": float(break_end), "value": cumulative})
                cursor_ms = break_end
            else:
                cursor_ms = run_end_ms
            last_anchor_is_break_end = False
        else:
            run_start_ms = max(cursor_ms, now_ms)
            if not updated_anchors or updated_anchors[-1]["timeMs"] != float(run_start_ms):
                updated_anchors.append({"timeMs": float(run_start_ms), "value": cumulative})
            run_end_ms = run_start_ms + int(run_def.target_hours * 3_600_000)
            cumulative += puzzle_count
            updated_anchors.append({"timeMs": float(run_end_ms), "value": cumulative})
            if run_def.break_after_hours > 0:
                break_end = run_end_ms + int(run_def.break_after_hours * 3_600_000)
                updated_anchors.append({"timeMs": float(break_end), "value": cumulative})
                cursor_ms = break_end
            else:
                cursor_ms = run_end_ms

    if not updated_anchors:
        updated_anchors = [{"timeMs": float(orig_start_ms), "value": 0.0}]

    actual_anchors: list[dict[str, float]] = [{"timeMs": float(orig_start_ms), "value": 0.0}]
    cum_actual = 0.0
    last_actual_ms = orig_start_ms

    for run in sorted(all_runs, key=lambda r: r.started_at):
        run_start_ms = _ms(run.started_at)
        actual_anchors.append({"timeMs": float(run_start_ms), "value": cum_actual})
        if run.completed_at is not None:
            sampled = _sample_intra_run_anchors(resolve_times.get(run.id, []), _INTRA_RUN_ANCHORS)
            for t, puzzle_idx in sampled:
                actual_anchors.append({"timeMs": float(t), "value": float(cum_actual + min(puzzle_idx, puzzle_count))})
            cum_actual += puzzle_count
            run_end_ms = _ms(run.completed_at)
            actual_anchors.append({"timeMs": float(run_end_ms), "value": cum_actual})
            last_actual_ms = run_end_ms
        else:
            effective_n = max(1, round(_INTRA_RUN_ANCHORS * active_resolved / puzzle_count)) if puzzle_count > 0 else 1
            sampled = _sample_intra_run_anchors(resolve_times.get(run.id, []), effective_n)
            for t, puzzle_idx in sampled:
                actual_anchors.append({"timeMs": float(t), "value": float(cum_actual + min(puzzle_idx, active_resolved))})
            actual_anchors.append({"timeMs": float(now_ms), "value": float(cum_actual + active_resolved)})
            last_actual_ms = now_ms

    if terminal_ms is not None:
        # Include the original schedule's projected end so an early completion
        # still shows the full planned window. updated_anchors is excluded here
        # because for aborted trainings it projects unstarted future runs forward,
        # which would push the chart far into the future.
        extend_to = max(terminal_ms, int(original_anchors[-1]["timeMs"]))
    else:
        extend_to = now_ms
    if last_actual_ms < extend_to:
        actual_anchors.append({"timeMs": float(extend_to), "value": cum_actual})
        last_actual_ms = extend_to

    # For ongoing trainings, guarantee the dotted updated-expected line starts
    # exactly at today so it doesn't jump from a future anchor straight to now.
    if terminal_ms is None and not any(int(a["timeMs"]) == now_ms for a in updated_anchors):
        val_at_now = _interpolate_anchors(updated_anchors, now_ms)
        if val_at_now is not None:
            updated_anchors.append({"timeMs": float(now_ms), "value": val_at_now})
            updated_anchors.sort(key=lambda a: a["timeMs"])

    all_times = sorted({
        int(a["timeMs"]) for a in original_anchors + updated_anchors + actual_anchors
    })

    total_expected_puzzles = len(schedule_cfg.runs) * puzzle_count

    points: list[dict[str, object]] = []
    for t in all_times:
        points.append({
            "timeMs": t,
            "originalExpected": _interpolate_anchors(original_anchors, t),
            "updatedExpected": _interpolate_anchors(updated_anchors, t) if t >= now_ms else None,
            "actual": _interpolate_anchors(actual_anchors, t) if t <= last_actual_ms else None,
        })

    return {
        "points": points,
        "totalExpectedPuzzles": total_expected_puzzles,
        "nowMs": now_ms,
    }


def get_training_detail_status(training_id: int, user_id: int, tz_str: str = "UTC") -> dict[str, object]:
    training, schedule_cfg, puzzle_count = _load_training_context(training_id, user_id, require_owner=False)

    now = datetime.now(UTC)
    now_ms = _ms(now)

    all_runs = list(
        db.session.scalars(
            sa.select(Run)
            .where(Run.training_id == training_id, Run.aborted_at.is_(None))
            .order_by(Run.run_index)
        ).all()
    )
    completed_runs = [r for r in all_runs if r.completed_at is not None]
    active_run = next((r for r in all_runs if r.completed_at is None), None)

    # Secondary: original calendar comparison
    first_run = all_runs[0] if all_runs else None
    orig_start_ms = _ms(first_run.started_at) if first_run else now_ms
    original_anchors = _build_expected_anchors_from(orig_start_ms, 0.0, schedule_cfg.runs, puzzle_count)
    original_expected_now = _interpolate_anchors(original_anchors, now_ms) or 0.0

    actual_resolved = len(completed_runs) * puzzle_count
    active_resolved = 0
    active_total_items = 0
    if active_run is not None:
        active_resolved, active_total_items = _get_active_run_resolved(active_run)
        actual_resolved += active_resolved

    secondary: dict[str, object] = {
        "originalExpectedResolvedByNow": round(original_expected_now),
        "actualResolved": actual_resolved,
        "deltaPuzzlesVsOriginal": actual_resolved - round(original_expected_now),
    }

    base = compute_training_state(
        completed_runs=completed_runs,
        active_run=active_run,
        schedule_cfg=schedule_cfg,
        training=training,
        now=now,
        tz_str=tz_str,
        active_resolved=active_resolved if active_run is not None else None,
        active_total_items=active_total_items if active_run is not None else None,
    )

    return {**base, **secondary}


def get_training_insights(
    schedule_id: int,
    user_id: int,
    run_indices: list[int],
    participant_ids: list[int],
) -> dict[str, object]:
    my_training = get_my_training_for_schedule(schedule_id, user_id)
    if my_training is None:
        raise ForbiddenError("Not enrolled", "You must be enrolled in this schedule to perform this action.")

    if participant_ids:
        enrolled_ids = list(
            db.session.scalars(
                sa.select(Training.id).where(
                    Training.id.in_(participant_ids),
                    Training.schedule_id == schedule_id,
                )
            ).all()
        )
        if len(enrolled_ids) != len(set(participant_ids)):
            raise ValidationError("Invalid participants", "One or more of the selected participants are not enrolled in this schedule.")

    return {"datapoints": []}


def get_training_run_solve_times(training_id: int) -> list[dict[str, object]]:
    training = db.session.get(Training, training_id)
    if training is None:
        raise NotFoundError("Training not found", "The requested training does not exist.")

    rows = db.session.execute(
        sa.text("""
            SELECT
                r.run_index,
                AVG(last_attempt.time_spent_ms) AS avg_solve_time_ms
            FROM runs r
            JOIN run_training_items rp ON rp.run_id = r.id
            JOIN LATERAL (
                SELECT pa.time_spent_ms
                FROM training_attempts pa
                WHERE pa.run_training_item_id = rp.id
                  AND pa.status != 'in_progress'
                ORDER BY pa.try_number DESC
                LIMIT 1
            ) last_attempt ON last_attempt.time_spent_ms IS NOT NULL
            WHERE r.training_id = :training_id
              AND r.aborted_at IS NULL
            GROUP BY r.id, r.run_index
            ORDER BY r.run_index
        """),
        {"training_id": training_id},
    ).all()

    return [
        {
            "runIndex": int(row.run_index),
            "avgSolveTimeMs": float(row.avg_solve_time_ms) if row.avg_solve_time_ms is not None else None,
        }
        for row in rows
    ]
