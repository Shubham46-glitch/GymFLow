"""Idempotent CLI helper to seed or safely reset Payment Management DEMO records in MongoDB."""

import argparse
import json
import sys
from pathlib import Path

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.db.mongo import ensure_indexes, get_database  # noqa: E402
from app.services.demo_seed_service import (  # noqa: E402
    reset_payment_demo_data,
    seed_expiry_demo_members,
    seed_payment_demo_data,
)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Seed or reset GymFlow Payment Management DEMO data without touching real records."
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Safely remove only DEMO records (isDemo=True) from the target gym.",
    )
    parser.add_argument(
        "--expiry",
        action="store_true",
        help="Seed the 2 expiry-test demo members (one Expiring Tomorrow, one Expired).",
    )
    parser.add_argument("--gym-id", default=None, help="Optional target gymId.")
    parser.add_argument("--owner-email", default=None, help="Optional target owner email.")
    args = parser.parse_args()

    db = get_database()
    ensure_indexes(db)

    if args.reset:
        result = reset_payment_demo_data(db, gym_id=args.gym_id, owner_email=args.owner_email)
    elif args.expiry:
        result = seed_expiry_demo_members(db, gym_id=args.gym_id, owner_email=args.owner_email)
    else:
        result = seed_payment_demo_data(db, gym_id=args.gym_id, owner_email=args.owner_email)

    print(json.dumps(result, indent=2, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
