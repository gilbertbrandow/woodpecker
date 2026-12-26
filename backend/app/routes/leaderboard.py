from flask import Blueprint, Response, jsonify, request, session

from app.decorators import login_required
from app.services import leaderboard as leaderboard_svc
from app.table_contract import TableQuery

leaderboard_bp = Blueprint("leaderboard", __name__, url_prefix="/leaderboard")


@leaderboard_bp.get("")
@login_required
def get_leaderboard() -> Response:
    tq = TableQuery(request, leaderboard_svc.RUN_BOARD_TABLE)
    return jsonify(leaderboard_svc.run_board_page(session["user_id"], tq))


@leaderboard_bp.get("/weekly")
@login_required
def get_weekly_leaderboard() -> Response:
    tq = TableQuery(request, leaderboard_svc.WEEKLY_BOARD_TABLE)
    return jsonify(leaderboard_svc.get_weekly_board(tq))
