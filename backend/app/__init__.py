import os
from datetime import UTC, datetime

import sentry_sdk
import sqlalchemy as sa
from flask import Flask, session
from sentry_sdk.integrations.flask import FlaskIntegration
from sentry_sdk.integrations.sqlalchemy import SqlalchemyIntegration

from app.cli import register_commands
from app.errors import register_error_handlers
from app.exceptions import AppError
from app.extensions import cors, db, migrate
from app.routes.admin import admin_bp
from app.routes.auth import auth_bp
from app.routes.dashboard import dashboard_bp
from app.routes.health import health_bp
from app.routes.leaderboard import leaderboard_bp
from app.routes.openings import openings_bp
from app.routes.runs import runs_bp
from app.routes.schedules import schedules_bp
from app.routes.settings import settings_bp
from app.routes.sources import sources_bp
from app.routes.subsets import subsets_bp
from app.routes.themes import themes_bp
from app.routes.training import training_bp
from app.routes.training_items import training_items_bp
from app.routes.users import users_bp


def _init_sentry() -> None:
    dsn = os.environ.get("SENTRY_DSN")
    if not dsn:
        return
    sentry_sdk.init(
        dsn=dsn,
        integrations=[FlaskIntegration(), SqlalchemyIntegration()],
        environment=os.environ.get("FLASK_ENV", "production"),
        traces_sample_rate=0.1,
        data_collection={
            "user_info": False,
            "http_bodies": [],
            "database_query_data": False,
            "http_headers": {
                "request": {
                    "mode": "denylist",
                    "terms": ["forwarded", "-ip", "remote-", "via", "-user"],
                },
            },
            "cookies": {
                "mode": "denylist",
                "terms": ["forwarded", "-ip", "remote-", "via", "-user"],
            },
            "url_query_params": {
                "mode": "denylist",
                "terms": ["forwarded", "-ip", "remote-", "via", "-user"],
            },
        },
        ignore_errors=[AppError],
    )


def create_app() -> Flask:
    _init_sentry()

    app = Flask(__name__)

    app.config["SECRET_KEY"] = os.environ["SECRET_KEY"]
    database_url = os.environ["DATABASE_URL"]
    if database_url.startswith("postgresql://"):
        database_url = database_url.replace("postgresql://", "postgresql+psycopg2://", 1)
    app.config["SQLALCHEMY_DATABASE_URI"] = database_url
    app.config["SQLALCHEMY_ENGINE_OPTIONS"] = {"pool_pre_ping": True}
    app.config["SESSION_COOKIE_SECURE"] = os.environ.get("SESSION_COOKIE_SECURE", "0") == "1"
    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

    db.init_app(app)
    cors.init_app(app, origins=[os.environ.get("APP_ORIGIN", "http://localhost:5173")], supports_credentials=True)
    migrate.init_app(app, db)

    @app.before_request
    def set_sentry_user() -> None:
        user_id = session.get("user_id")
        if user_id:
            sentry_sdk.set_user({"id": str(user_id)})

    @app.before_request
    def update_last_seen() -> None:
        from datetime import timedelta

        from sqlalchemy.exc import OperationalError

        from app.models.user import User
        user_id = session.get("user_id")
        if not user_id:
            return
        try:
            db.session.execute(
                sa.update(User)
                .where(
                    User.id == user_id,
                    sa.or_(
                        User.last_seen_at.is_(None),
                        User.last_seen_at < datetime.now(UTC) - timedelta(minutes=1),
                    ),
                )
                .values(last_seen_at=datetime.now(UTC))
                .execution_options(synchronize_session=False)
            )
            db.session.commit()
        except OperationalError:
            db.session.rollback()

    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(settings_bp)
    app.register_blueprint(subsets_bp)
    app.register_blueprint(schedules_bp)
    app.register_blueprint(training_bp)
    app.register_blueprint(runs_bp)
    app.register_blueprint(themes_bp)
    app.register_blueprint(openings_bp)
    app.register_blueprint(leaderboard_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(sources_bp)
    app.register_blueprint(users_bp)
    app.register_blueprint(admin_bp)
    app.register_blueprint(training_items_bp)

    register_commands(app)
    register_error_handlers(app)

    return app
