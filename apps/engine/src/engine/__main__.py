import argparse
import logging
import re
import signal

from engine.match import STOP


def _year(text: str) -> int:
    if not re.fullmatch(r"2\d{3}", text):
        raise argparse.ArgumentTypeError(f"{text!r} is not a year of four digits")
    return int(text)


def _codes(text: str) -> list[str]:
    codes = [code.strip() for code in text.split(",")]
    if not all(codes):
        raise argparse.ArgumentTypeError(f"{text!r} is not a list of codes with commas between them")
    return codes


def _arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="engine")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("match", help="play the matches, until asked to stop")
    season = commands.add_parser("season", help="write a season, whole or not at all")
    season.add_argument("year", type=_year, help="the year it starts in: 2026 for 2026-2027")
    season.add_argument(
        "--dry-run", action="store_true", help="do everything, then undo it instead of committing"
    )
    season.add_argument(
        "--committees",
        type=_codes,
        metavar="CODES",
        help="only the clubs of these departments: 22,29,2A",
    )
    season.add_argument(
        "--without-national",
        dest="national",
        action="store_false",
        help="no national championships, for committees with too few teams to fill them",
    )
    replay = commands.add_parser("replay", help="play again a match that was set aside")
    replay.add_argument("match", type=int, help="its number")
    return parser.parse_args()


def main() -> None:
    arguments = _arguments()
    if arguments.command == "match":
        # Held until the loop asks for them. First of all: in a container, a signal that
        # comes before a program handles it is lost.
        signal.pthread_sigmask(signal.SIG_BLOCK, STOP)
    else:
        # A container is stopped with SIGTERM, which its first process ignores unless told
        # otherwise. As with Ctrl-C, what is not committed is undone.
        signal.signal(signal.SIGTERM, signal.default_int_handler)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    # Before the command is imported, so that a fault in its modules is reported too.
    from engine.shared import reports

    reports.start()
    if arguments.command == "season":
        from engine.season import command as season

        try:
            season.run(
                arguments.year,
                committees=arguments.committees,
                national=arguments.national,
                dry_run=arguments.dry_run,
            )
        except KeyboardInterrupt:
            raise SystemExit("Season: stopped. Run it again: it says if the season was written.") from None
    elif arguments.command == "replay":
        from engine.match import replay

        replay.run(arguments.match)
    else:
        from engine.match import command as match

        match.run()


if __name__ == "__main__":
    main()
