"""Consolidate operation-context documents: keep hot region, archive older ops.

Usage:
    python manage.py consolidate_operation_context
    python manage.py consolidate_operation_context --hot-n 50
"""

import sys
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand

_CRM_CONTEXT_DIR = Path(settings.BASE_DIR).parent / "Agent" / "crm-context"
if str(_CRM_CONTEXT_DIR) not in sys.path:
    sys.path.insert(0, str(_CRM_CONTEXT_DIR))


class Command(BaseCommand):
    help = "Archive older operations in per-user operation-context documents"

    def add_arguments(self, parser):
        parser.add_argument(
            "--hot-n",
            type=int,
            default=None,
            help="Number of recent operations to keep (default: config value)",
        )

    def handle(self, *args, **options):
        from config import load_config
        from store import all_documents, consolidate

        cfg = load_config()
        hot_n = options["hot_n"] if options["hot_n"] is not None else cfg.hot_n
        if hot_n is None or hot_n < 1:
            hot_n = cfg.hot_n

        changed = 0
        for _path, uid, org in all_documents(cfg.store_root):
            if consolidate(cfg.store_root, uid, org, hot_n):
                changed += 1
                self.stdout.write(f"consolidated {uid}/{org}")
        self.stdout.write(self.style.SUCCESS(f"operation context consolidation done: {changed} updated"))
