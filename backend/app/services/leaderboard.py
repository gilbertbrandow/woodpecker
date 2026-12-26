from __future__ import annotations

import sqlalchemy as sa

from app.exceptions import ForbiddenError, NotFoundError, ValidationError
from app.extensions import db
from app.models.training import Training
from app.services.user_ref import user_ref_from_row
from app.table_contract import (
    SqlQuery,
    TableContract,
    TableQuery,
    date_filter,
    entity,
    multi,
    range_filter,
    set_filter,
    sql_column,
    sql_search,
    sql_sort,
    sql_status,
)
from app.table_query import FilterList, Paginator

_EMPTY_FILTER = FilterList(op='is')

_STATUS_SQL = {
    'active':    'r.completed_at IS NULL AND r.aborted_at IS NULL',
    'completed': 'r.completed_at IS NOT NULL AND r.aborted_at IS NULL',
    'aborted':   'r.aborted_at IS NOT NULL',
}

RUN_BOARD_TABLE: TableContract[SqlQuery] = TableContract(
    name="runBoard",
    path="/leaderboard",
    search=sql_search("u.display_name", "s.name"),
    filters={
        "userId": entity(apply=sql_column("u.id")),
        "scheduleId": entity(apply=sql_column("t.schedule_id")),
        "status": multi(["active", "completed", "aborted"], apply=sql_status(_STATUS_SQL)),
        "startedAt": date_filter(apply=sql_column("r.started_at")),
        "avgRating": range_filter(apply=sql_column("rs.avg_rating")),
        "resolvedCount": range_filter(apply=sql_column("COALESCE(rs.resolved_count, 0)", as_int=True)),
    },
    sorts={
        "accuracyPct": sql_sort("accuracy_pct"),
        "deltaAccuracyPct": sql_sort("delta_accuracy_pct"),
        "avgRating": sql_sort("rs.avg_rating"),
        "avgSolveTimeMs": sql_sort("rs.avg_solve_time_ms"),
        "avgTimeSolvedMs": sql_sort("rs.avg_time_solved_ms"),
        "avgTimeFailedMs": sql_sort("rs.avg_time_failed_ms"),
        "resolvedCount": sql_sort("COALESCE(rs.resolved_count, 0)"),
    },
    default_sort=("accuracyPct", "desc"),
    params={"trainingId": "int", "runIndex": "int"},
)

WEEKLY_BOARD_TABLE: TableContract[SqlQuery] = TableContract(
    name="weeklyBoard",
    path="/leaderboard/weekly",
    search=sql_search("u.display_name"),
    filters={
        "userId": entity(apply=sql_column("u.id")),
        "puzzles": range_filter(apply=sql_column("COALESCE(ws.resolved_count, 0)", as_int=True)),
        "avgRating": range_filter(apply=sql_column("ws.avg_rating")),
        "scheduleIds": set_filter(apply=sql_column("ws.schedule_ids")),
    },
    sorts={
        "puzzlesAttempted": sql_sort("COALESCE(ws.resolved_count, 0)"),
        "lichessTacticPct": sql_sort("lichess_tactic_pct"),
        "scrapedPositionalPct": sql_sort("scraped_positional_pct"),
        "decoyPct": sql_sort("decoy_pct"),
        "avgRating": sql_sort("ws.avg_rating"),
        "avgAccuracyPct": sql_sort("avg_accuracy_pct"),
        "avgSolveTimeMs": sql_sort("ws.avg_solve_time_ms"),
    },
    default_sort=("puzzlesAttempted", "desc"),
)


def run_board_page(user_id: int, tq: TableQuery[SqlQuery]) -> dict[str, object]:
    training_id = tq.param("trainingId")
    run_index = tq.param("runIndex")
    schedule_scope = tq.filter_value("scheduleId")
    query = tq.apply(SqlQuery())
    exclude_aborted = False
    pinned_run_index: int | None = None
    if training_id is not None or run_index is not None:
        if not isinstance(training_id, int) or not isinstance(run_index, int):
            raise ValidationError("Invalid leaderboard context", "trainingId and runIndex must be given together.")
        training = db.session.get(Training, training_id)
        if training is None:
            raise NotFoundError("Training not found", "The requested training does not exist.")
        if training.user_id != user_id:
            raise ForbiddenError("Access denied", "You do not have permission to view this leaderboard.")
        pinned = FilterList(op="is", int_values=[training.schedule_id])
        pinned.apply(query.conditions, query.params, "t.schedule_id", prefix="pinned_sched")
        schedule_scope = pinned
        exclude_aborted = True
        pinned_run_index = run_index
    items, total = get_run_board(
        query=query,
        schedule_filter=schedule_scope if isinstance(schedule_scope, FilterList) else None,
        run_index=pinned_run_index,
        exclude_aborted=exclude_aborted,
        paginator=tq.paginator,
    )
    return {"items": items, "total": total}


def get_run_board(
    query: SqlQuery | None = None,
    schedule_filter: FilterList | None = None,
    run_index: int | None = None,
    exclude_aborted: bool = False,
    paginator: Paginator | None = None,
) -> tuple[list[dict[str, object]], int]:
    if paginator is None:
        paginator = Paginator(page=1, page_size=50)
    if query is None:
        query = SqlQuery()
        if schedule_filter is not None:
            schedule_filter.apply(query.conditions, query.params, "t.schedule_id", prefix="sched")
    sch_f = schedule_filter or _EMPTY_FILTER
    conditions = query.conditions
    params = query.params

    if run_index is not None:
        conditions.append("r.run_index = :run_index")
        params["run_index"] = run_index
    if exclude_aborted:
        conditions.append("r.aborted_at IS NULL")

    where = ("WHERE " + " AND ".join(conditions)) if conditions else ""
    order_by = f"{query.order_by or 'accuracy_pct DESC NULLS LAST'}, r.id ASC"

    # Scope run_stats to relevant runs only — prevents the CTE from scanning all
    # run_training_items regardless of the outer schedule/run_index filters.
    target_conds: list[str] = []
    sch_f.apply(target_conds, params, "t.schedule_id", prefix="scope_sched")
    if run_index is not None:
        target_conds.append("r.run_index BETWEEN :run_index_prev AND :run_index")
        params["run_index_prev"] = run_index - 1
    target_where = ("WHERE " + " AND ".join(target_conds)) if target_conds else ""

    params.update(paginator.params)

    rows = db.session.execute(
        sa.text(f"""
            WITH target_run_ids AS (
                SELECT r.id
                FROM runs r
                JOIN trainings t ON t.id = r.training_id
                {target_where}
            ),
            run_stats AS (
                SELECT
                    rp.run_id,
                    COUNT(*)                                              AS total_puzzles,
                    COUNT(*) FILTER (WHERE att.first_solved)              AS first_solved_count,
                    COUNT(*) FILTER (WHERE att.resolved)                  AS resolved_count,
                    AVG(
                        CASE ti.source_type::text
                            WHEN 'LICHESS_TACTIC'     THEN lt.rating
                            WHEN 'SCRAPED_POSITIONAL' THEN
                                CASE spd.value
                                    WHEN 1 THEN 1500
                                    WHEN 2 THEN 1800
                                    WHEN 3 THEN 2000
                                    WHEN 4 THEN 2200
                                END
                            ELSE NULL
                        END
                    )                                                     AS avg_rating,
                    AVG(att.last_resolved_ms)                            AS avg_solve_time_ms,
                    AVG(att.first_solve_ms)                              AS avg_time_solved_ms,
                    AVG(att.last_failed_ms)                              AS avg_time_failed_ms
                FROM target_run_ids tr
                JOIN run_training_items rp ON rp.run_id = tr.id
                JOIN training_items ti ON ti.id = rp.training_item_id
                LEFT JOIN lichess_tactics lt  ON lt.training_item_id = rp.training_item_id
                LEFT JOIN scraped_positional_puzzles spp ON spp.training_item_id = rp.training_item_id
                LEFT JOIN scraped_positional_difficulties spd ON spd.id = spp.difficulty_id
                LEFT JOIN LATERAL (
                    SELECT
                        bool_or(pa.status = 'solved' AND pa.try_number = 1) AS first_solved,
                        bool_or(pa.status != 'in_progress')                 AS resolved,
                        (array_agg(pa.time_spent_ms ORDER BY pa.try_number DESC)
                            FILTER (WHERE pa.status != 'in_progress'))[1]   AS last_resolved_ms,
                        (array_agg(pa.time_spent_ms)
                            FILTER (WHERE pa.status = 'solved' AND pa.try_number = 1))[1] AS first_solve_ms,
                        (array_agg(pa.time_spent_ms ORDER BY pa.try_number DESC)
                            FILTER (WHERE pa.status = 'failed'))[1]         AS last_failed_ms
                    FROM training_attempts pa
                    WHERE pa.run_training_item_id = rp.id
                ) att ON true
                GROUP BY rp.run_id
            )
            SELECT
                r.id          AS run_id,
                r.training_id,
                r.run_index,
                r.started_at,
                r.completed_at,
                r.aborted_at,
                u.id          AS user_id,
                u.display_name,
                u.avatar_url,
                u.last_seen_at,
                u.country_code,
                s.id          AS schedule_id,
                s.name        AS schedule_name,
                COALESCE(rs.first_solved_count, 0)  AS first_solved_count,
                COALESCE(rs.resolved_count, 0)       AS resolved_count,
                COALESCE(rs.total_puzzles, 0)        AS total_puzzles,
                rs.avg_rating,
                rs.avg_solve_time_ms,
                rs.avg_time_solved_ms,
                rs.avg_time_failed_ms,
                CASE
                    WHEN COALESCE(rs.resolved_count, 0) > 0
                    THEN rs.first_solved_count::float / rs.resolved_count * 100
                    ELSE NULL
                END AS accuracy_pct,
                CASE
                    WHEN COALESCE(rs.resolved_count, 0) > 0
                     AND COALESCE(prev_rs.resolved_count, 0) > 0
                    THEN ROUND(
                        (
                            (rs.first_solved_count::float / rs.resolved_count * 100)
                            - (prev_rs.first_solved_count::float / prev_rs.resolved_count * 100)
                        )::numeric,
                        1
                    )::float
                    ELSE NULL
                END AS delta_accuracy_pct,
                COUNT(*) OVER() AS total_count
            FROM runs r
            JOIN trainings t ON t.id = r.training_id
            JOIN users u     ON u.id = t.user_id
            JOIN schedules s ON s.id = t.schedule_id
            LEFT JOIN run_stats rs ON rs.run_id = r.id
            LEFT JOIN runs prev_r
                ON prev_r.training_id = r.training_id
               AND prev_r.run_index = r.run_index - 1
               AND prev_r.aborted_at IS NULL
            LEFT JOIN run_stats prev_rs ON prev_rs.run_id = prev_r.id
            {where}
            ORDER BY {order_by}
            LIMIT :page_limit OFFSET :page_offset
        """),
        params,
    ).all()

    def _mapper(row: object) -> dict[str, object]:
        if row.aborted_at is not None:  # type: ignore[attr-defined]
            status = "aborted"
        elif row.completed_at is not None:  # type: ignore[attr-defined]
            status = "completed"
        else:
            status = "active"
        accuracy_pct = float(row.accuracy_pct) if row.accuracy_pct is not None else None  # type: ignore[attr-defined]
        if accuracy_pct is not None:
            accuracy_pct = round(accuracy_pct, 1)
        return {
            "runId": int(row.run_id),  # type: ignore[attr-defined]
            "trainingId": int(row.training_id),  # type: ignore[attr-defined]
            "runIndex": int(row.run_index),  # type: ignore[attr-defined]
            "startedAt": row.started_at.isoformat(),  # type: ignore[attr-defined]
            "completedAt": row.completed_at.isoformat() if row.completed_at else None,  # type: ignore[attr-defined]
            "abortedAt": row.aborted_at.isoformat() if row.aborted_at else None,  # type: ignore[attr-defined]
            "status": status,
            "user": user_ref_from_row(int(row.user_id), row.display_name, row.avatar_url, row.last_seen_at, row.country_code),  # type: ignore[attr-defined]
            "scheduleId": int(row.schedule_id),  # type: ignore[attr-defined]
            "scheduleName": row.schedule_name,  # type: ignore[attr-defined]
            "firstSolvedCount": int(row.first_solved_count),  # type: ignore[attr-defined]
            "resolvedCount": int(row.resolved_count),  # type: ignore[attr-defined]
            "totalPuzzles": int(row.total_puzzles),  # type: ignore[attr-defined]
            "accuracyPct": accuracy_pct,
            "avgRating": float(row.avg_rating) if row.avg_rating is not None else None,  # type: ignore[attr-defined]
            "avgSolveTimeMs": float(row.avg_solve_time_ms) if row.avg_solve_time_ms is not None else None,  # type: ignore[attr-defined]
            "avgTimeSolvedMs": float(row.avg_time_solved_ms) if row.avg_time_solved_ms is not None else None,  # type: ignore[attr-defined]
            "avgTimeFailedMs": float(row.avg_time_failed_ms) if row.avg_time_failed_ms is not None else None,  # type: ignore[attr-defined]
            "deltaAccuracyPct": float(row.delta_accuracy_pct) if row.delta_accuracy_pct is not None else None,  # type: ignore[attr-defined]
        }

    return paginator.paginate(rows, _mapper)


def get_weekly_board(tq: TableQuery[SqlQuery]) -> dict[str, object]:
    paginator = tq.paginator
    query = tq.apply(SqlQuery())
    params = query.params
    outer_where = query.where
    order_by = f"{query.order_by}, u.display_name ASC NULLS LAST"

    params.update(paginator.params)

    rows = db.session.execute(
        sa.text(f"""
            WITH weekly_stats AS (
                SELECT
                    t.user_id,
                    COUNT(DISTINCT rp.id) FILTER (WHERE pa.status = 'solved' AND pa.try_number = 1)
                                                AS puzzles_solved,
                    COUNT(DISTINCT rp.id)       AS resolved_count,
                    COUNT(DISTINCT rp.id) FILTER (WHERE ti.source_type::text = 'LICHESS_TACTIC')     AS lichess_tactic_count,
                    COUNT(DISTINCT rp.id) FILTER (WHERE ti.source_type::text = 'SCRAPED_POSITIONAL') AS scraped_positional_count,
                    COUNT(DISTINCT rp.id) FILTER (WHERE ti.source_type::text = 'DECOY')              AS decoy_count,
                    AVG(
                        CASE ti.source_type::text
                            WHEN 'LICHESS_TACTIC'     THEN lt.rating
                            WHEN 'SCRAPED_POSITIONAL' THEN
                                CASE spd.value
                                    WHEN 1 THEN 1500
                                    WHEN 2 THEN 1800
                                    WHEN 3 THEN 2000
                                    WHEN 4 THEN 2200
                                END
                            ELSE NULL
                        END
                    )                           AS avg_rating,
                    AVG(pa.time_spent_ms)       AS avg_solve_time_ms,
                    ARRAY_AGG(DISTINCT s.name ORDER BY s.name)           AS schedule_names,
                    ARRAY_AGG(DISTINCT t.schedule_id ORDER BY t.schedule_id) AS schedule_ids
                FROM training_attempts pa
                JOIN run_training_items rp ON rp.id = pa.run_training_item_id
                JOIN runs r       ON r.id = rp.run_id
                JOIN trainings t  ON t.id = r.training_id
                JOIN schedules s  ON s.id = t.schedule_id
                JOIN training_items ti ON ti.id = rp.training_item_id
                LEFT JOIN lichess_tactics lt  ON lt.training_item_id = rp.training_item_id
                LEFT JOIN scraped_positional_puzzles spp ON spp.training_item_id = rp.training_item_id
                LEFT JOIN scraped_positional_difficulties spd ON spd.id = spp.difficulty_id
                WHERE pa.completed_at >= NOW() - INTERVAL '7 days'
                  AND pa.status != 'in_progress'
                GROUP BY t.user_id
            ),
            active_users AS (
                SELECT DISTINCT t.user_id
                FROM trainings t
                JOIN runs r ON r.training_id = t.id AND r.aborted_at IS NULL
            )
            SELECT
                u.id                                     AS user_id,
                u.display_name,
                u.avatar_url,
                u.last_seen_at,
                u.country_code,
                COALESCE(ws.puzzles_solved, 0)                AS puzzles_solved,
                COALESCE(ws.resolved_count, 0)               AS resolved_count,
                COALESCE(ws.lichess_tactic_count, 0)         AS lichess_tactic_count,
                COALESCE(ws.scraped_positional_count, 0)     AS scraped_positional_count,
                COALESCE(ws.decoy_count, 0)                  AS decoy_count,
                ws.avg_rating,
                ws.avg_solve_time_ms,
                COALESCE(ws.schedule_names, ARRAY[]::text[]) AS schedule_names,
                CASE WHEN COALESCE(ws.resolved_count, 0) > 0 THEN ROUND((ws.puzzles_solved::float / ws.resolved_count * 100)::numeric, 1)::float ELSE NULL END AS avg_accuracy_pct,
                CASE WHEN COALESCE(ws.resolved_count, 0) > 0 THEN ROUND((ws.lichess_tactic_count::float / ws.resolved_count * 100)::numeric, 1)::float ELSE NULL END AS lichess_tactic_pct,
                CASE WHEN COALESCE(ws.resolved_count, 0) > 0 THEN ROUND((ws.scraped_positional_count::float / ws.resolved_count * 100)::numeric, 1)::float ELSE NULL END AS scraped_positional_pct,
                CASE WHEN COALESCE(ws.resolved_count, 0) > 0 THEN ROUND((ws.decoy_count::float / ws.resolved_count * 100)::numeric, 1)::float ELSE NULL END AS decoy_pct,
                COUNT(*) OVER() AS total_count
            FROM active_users au
            JOIN users u ON u.id = au.user_id
            LEFT JOIN weekly_stats ws ON ws.user_id = au.user_id
            {outer_where}
            ORDER BY {order_by}
            LIMIT :page_limit OFFSET :page_offset
        """),
        params,
    ).all()

    def _mapper(row: object) -> dict[str, object]:
        return {
            "user": user_ref_from_row(int(row.user_id), row.display_name, row.avatar_url, row.last_seen_at, row.country_code),  # type: ignore[attr-defined]
            "puzzlesAttempted": int(row.resolved_count),  # type: ignore[attr-defined]
            "lichessTacticPct": float(row.lichess_tactic_pct) if row.lichess_tactic_pct is not None else None,  # type: ignore[attr-defined]
            "scrapedPositionalPct": float(row.scraped_positional_pct) if row.scraped_positional_pct is not None else None,  # type: ignore[attr-defined]
            "decoyPct": float(row.decoy_pct) if row.decoy_pct is not None else None,  # type: ignore[attr-defined]
            "avgRating": float(row.avg_rating) if row.avg_rating is not None else None,  # type: ignore[attr-defined]
            "avgAccuracyPct": float(row.avg_accuracy_pct) if row.avg_accuracy_pct is not None else None,  # type: ignore[attr-defined]
            "avgSolveTimeMs": float(row.avg_solve_time_ms) if row.avg_solve_time_ms is not None else None,  # type: ignore[attr-defined]
            "scheduleNames": list(row.schedule_names) if row.schedule_names else [],  # type: ignore[attr-defined]
        }

    items, total = paginator.paginate(rows, _mapper)
    return {"items": items, "total": total}
