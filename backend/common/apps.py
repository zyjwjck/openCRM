from django.apps import AppConfig


class CommonConfig(AppConfig):
    name = "common"

    def ready(self):
        # Import signals to register them
        import common.signals  # noqa: F401
        # Register environment sanity checks (nanobot source version, etc.)
        import common.checks  # noqa: F401
