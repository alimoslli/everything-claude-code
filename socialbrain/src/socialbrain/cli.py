"""Command line: `socialbrain <command>`.

  seed        create the synthetic demo world and a demo account
  serve       run the API and web app on localhost
  demo        seed (if the database is empty) and serve
  benchmark   compare the engine with simple baselines on synthetic populations
  resilience  measure what survives when a provider shuts down
  retention   delete raw source records past their retention period
  rewrap      re-wrap all data keys under a new key-encryption key (rotation / suite migration)
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import db as dbmod


def _seed(n: int, seed_value: int) -> dict:
    from .simulation import demo

    dbmod.create_all()
    s = dbmod.new_session()
    try:
        out = demo.seed(s, n=n, seed_value=seed_value)
        s.commit()
        return out
    finally:
        s.close()


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="socialbrain", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="cmd", required=True)
    for name in ("seed", "demo"):
        p = sub.add_parser(name)
        p.add_argument("--members", type=int, default=150)
        p.add_argument("--seed", type=int, default=7)
        if name == "demo":
            p.add_argument("--host", default="127.0.0.1")
            p.add_argument("--port", type=int, default=8000)
    p = sub.add_parser("serve")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=8000)
    p = sub.add_parser("benchmark")
    p.add_argument("--members", type=int, default=200)
    p.add_argument("--seeds", type=int, nargs="+", default=[21, 22, 23])
    p.add_argument("--save", action="store_true", help="write docs/benchmarks/latest.json")
    p.add_argument("--learning", action="store_true", help="also run the outcome-learning experiment")
    p = sub.add_parser("resilience")
    p.add_argument("--members", type=int, default=200)
    p.add_argument("--seed", type=int, default=21)
    p.add_argument("--save", action="store_true", help="merge into docs/benchmarks/latest.json")
    sub.add_parser("retention")
    p = sub.add_parser("rewrap")
    p.add_argument("--hybrid-pq", action="store_true", help="wrap under the hybrid X25519 + ML-KEM-768 suite")
    args = parser.parse_args(argv)

    if args.cmd in ("seed", "demo"):
        out = _seed(args.members, args.seed)
        print(json.dumps(out, indent=2))
    if args.cmd in ("serve", "demo"):
        import uvicorn

        from .simulation import demo

        print(f"\nSocialBrain is starting on http://{args.host}:{args.port}")
        print(f"Demo account: {demo.DEMO_EMAIL} / {demo.DEMO_PASSWORD}  (synthetic data only)\n")
        uvicorn.run("socialbrain.api.app:app", host=args.host, port=args.port, log_level="warning")
    elif args.cmd == "benchmark":
        from .simulation import benchmark

        result = benchmark.run(n=args.members, seeds=tuple(args.seeds), verbose=True)
        print("\n" + benchmark.format_table(result))
        if args.learning:
            result["learning"] = benchmark.learning_experiment(n=args.members, train_seed=args.seeds[0] + 100, test_seed=args.seeds[0] + 101)
            le = result["learning"]
            if le.get("trained"):
                print(f"\nOutcome learning (train on one population, test on another): mv@k {le['engine']['mv@k']:.3f} -> {le['engine_plus_learned']['mv@k']:.3f}")
        if args.save:
            out = Path("docs/benchmarks/latest.json")
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(json.dumps(result, indent=2) + "\n")
            print(f"\nsaved {out}")
    elif args.cmd == "resilience":
        from .simulation import benchmark

        res = benchmark.resilience_experiment(n=args.members, seed=args.seed)
        print(json.dumps(res, indent=2))
        if args.save:
            out = Path("docs/benchmarks/latest.json")
            data = json.loads(out.read_text()) if out.exists() else {}
            data["resilience"] = res
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(json.dumps(data, indent=2) + "\n")
    elif args.cmd == "retention":
        from .integrations.service import IntegrationService

        s = dbmod.new_session()
        try:
            n = IntegrationService(s).sweep_retention()
            s.commit()
        finally:
            s.close()
        print(f"removed {n} expired source records")
    elif args.cmd == "rewrap":
        from .privacy import crypto
        from .privacy.keys import KeyService, get_kms

        kms = get_kms()
        key_id = kms.create_key(crypto.WRAP_HYBRID_X25519_MLKEM768 if args.hybrid_pq else crypto.WRAP_AES256GCM)
        s = dbmod.new_session()
        try:
            n = KeyService(s).rewrap_all()
            s.commit()
        finally:
            s.close()
        print(f"re-wrapped {n} data keys under {key_id}")


if __name__ == "__main__":
    main()
