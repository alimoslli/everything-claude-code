"""Command line: `socialbrain <command>`.

  seed        create the synthetic demo world and a demo account
  serve       run the API and web app on localhost
  demo        seed (if the database is empty) and serve
  benchmark   compare the engine with simple baselines on synthetic populations
  resilience  measure what survives when a provider shuts down
  timeline    simulate weeks of joins, deadlines and busy periods: does timing matter?
  studies     simulated studies of exploration, long-term outcomes and experiments
  cycle       run the weekly cycle on the local database (timing, exploration, experiment)
  experiment  create an experiment, or print the result of one
  retention   delete raw source records past their retention period
  rewrap      re-wrap all data keys under a new key-encryption key (rotation / suite migration)
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from . import db as dbmod


def _seed(n: int, seed_value: int, *, refresh_demo: bool = False) -> dict:
    from .config import get_settings
    from .simulation import demo

    marker = None
    url = get_settings().database_url
    if refresh_demo and url.startswith("sqlite:///"):
        marker = Path(url.removeprefix("sqlite:///")).with_suffix(".demo-version")
        if marker.parent.exists() and (not marker.exists() or marker.read_text().strip() != str(demo.DEMO_VERSION)):
            # An older demo world. Rebuild it, but only if it holds nothing but made-up data. Read
            # with plain SQL so a database from an older version of the schema can still be checked.
            from sqlalchemy import inspect, text

            stale = False
            try:
                eng = dbmod.get_engine()
                if inspect(eng).has_table("users"):
                    with eng.connect() as c:
                        rows = c.execute(text("SELECT email, is_synthetic FROM users")).all()
                    stale = bool(rows) and all(bool(syn) or email == demo.DEMO_EMAIL for email, syn in rows)
            except Exception as e:  # pragma: no cover - leave anything unreadable alone
                print(f"Could not check the existing database ({e}); leaving it as it is.")
            if stale:
                print("Refreshing the demo world to the latest version...")
                dbmod.drop_all()
    dbmod.create_all()
    s = dbmod.new_session()
    try:
        out = demo.seed(s, n=n, seed_value=seed_value)
        s.commit()
    finally:
        s.close()
    if marker is not None:
        marker.write_text(str(demo.DEMO_VERSION))
    return out


def _merge(update: dict) -> None:
    """Merge results into docs/benchmarks/latest.json without touching the other sections."""
    out = Path("docs/benchmarks/latest.json")
    data = json.loads(out.read_text()) if out.exists() else {}
    for key, value in update.items():
        if isinstance(value, dict) and isinstance(data.get(key), dict):
            data[key].update(value)
        else:
            data[key] = value
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(data, indent=2) + "\n")
    print(f"saved {out}")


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
    p = sub.add_parser("timeline")
    p.add_argument("--members", type=int, default=200)
    p.add_argument("--seeds", type=int, nargs="+", default=[41, 42, 43])
    p.add_argument("--attempts", type=int, nargs="+", default=[1, 2, 3], help="introductions a member has patience for")
    p.add_argument("--save", action="store_true", help="merge into docs/benchmarks/latest.json")
    p.add_argument("--key", default="timing", help="section of latest.json to save under")
    p = sub.add_parser("studies")
    p.add_argument("--members", type=int, default=200)
    p.add_argument("--only", choices=["exploration", "durable", "ab", "false_positive"], nargs="+")
    p.add_argument("--save", action="store_true", help="merge into docs/benchmarks/latest.json")
    p = sub.add_parser("cycle")
    p.add_argument("--experiment", default=None, help="key of a running experiment to interleave")
    p.add_argument("--dry-run", action="store_true", help="show what would be proposed without creating anything")
    p = sub.add_parser("experiment")
    p.add_argument("key")
    p.add_argument("--create", nargs="+", metavar="ARM", help="create it with these arms (first is the control)")
    p.add_argument("--metric", default=None)
    p.add_argument("--baseline", type=float, default=None, help="expected rate in the control arm")
    p.add_argument("--lift", type=float, default=None, help="smallest absolute change worth detecting")
    sub.add_parser("retention")
    p = sub.add_parser("datamap", help="what is stored where: every field and its zone")
    p.add_argument("--save", action="store_true", help="rewrite the generated part of docs/data-map.md")
    p = sub.add_parser("rewrap")
    p.add_argument("--hybrid-pq", action="store_true", help="wrap under the hybrid X25519 + ML-KEM-768 suite")
    args = parser.parse_args(argv)

    if args.cmd in ("seed", "demo"):
        out = _seed(args.members, args.seed, refresh_demo=args.cmd == "demo")
        print(json.dumps(out, indent=2))
    if args.cmd in ("serve", "demo"):
        import uvicorn

        from .simulation import demo

        print(f"\nSocial Print is starting on http://{args.host}:{args.port}")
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
    elif args.cmd == "timeline":
        from .simulation import timeline

        res = {}
        for k in args.attempts:
            r = timeline.experiment(n=args.members, seeds=tuple(args.seeds), attempts=k, verbose=True)
            print(f"\nAttempts per member: {k}\n" + timeline.format_table(r) + "\n")
            res[f"attempts_{k}"] = r
        if args.save:
            _merge({args.key: res})
    elif args.cmd == "studies":
        from .simulation import studies

        which = args.only or ["false_positive", "ab", "durable", "exploration"]
        runs = {"false_positive": lambda: studies.false_positive_study(), "ab": lambda: studies.ab_study(n=args.members, verbose=True),
                "durable": lambda: studies.durable_study(n=args.members, verbose=True),
                "exploration": lambda: studies.exploration_study(n=args.members, verbose=True)}
        res = {}
        for name in which:
            res[name] = runs[name]()
            print(f"\n== {name} ==\n" + json.dumps(res[name], indent=2))
        if args.save:
            _merge({"studies": res})
    elif args.cmd == "cycle":
        import numpy as np

        from .introductions import cycle
        from .learning import outcomes
        from .matching.engine import Engine

        dbmod.create_all()
        s = dbmod.new_session()
        try:
            engine = Engine(s)
            out = cycle.run_cycle(s, engine, rng=np.random.default_rng(), model=outcomes.train(s, engine),
                                  experiment_key=args.experiment, dry_run=args.dry_run)
            s.commit()
        finally:
            s.close()
        out["introductions"] = out["introductions"][:10]
        print(json.dumps(out, indent=2))
    elif args.cmd == "experiment":
        from . import experiments

        dbmod.create_all()
        s = dbmod.new_session()
        try:
            if args.create:
                exp = experiments.create(s, args.key, args.create, primary_metric=args.metric or "mutual", baseline=args.baseline, minimum_lift=args.lift)
                s.commit()
                print(json.dumps(experiments.experiment_dict(exp), indent=2))
            else:
                print(json.dumps(experiments.results(s, args.key, metric=args.metric), indent=2))
        finally:
            s.close()
    elif args.cmd == "datamap":
        from . import models  # noqa: F401  (registers the tables)
        from .privacy import zones

        bad = zones.problems()
        table = zones.as_markdown()
        if args.save:
            doc = Path("docs/data-map.md")
            head = doc.read_text().split(zones.MARKER)[0] if doc.exists() else "# Data map\n\n"
            doc.write_text(head + zones.MARKER + "\n\n" + table)
        print(table)
        if bad:
            raise SystemExit("\n".join(["The stored schema disagrees with the data map:", *bad]))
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
