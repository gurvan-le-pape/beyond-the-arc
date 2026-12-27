import argparse
import logging
import signal

from engine.match import STOP


def main() -> None:
    parser = argparse.ArgumentParser(prog="engine")
    parser.add_argument("command", choices=["season", "match"])
    command = parser.parse_args().command
    if command == "match":
        # Held until the loop asks for them. First of all: in a container, a signal that
        # comes before a program handles it is lost.
        signal.pthread_sigmask(signal.SIG_BLOCK, STOP)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    # Before the command is imported, so that a fault in its modules is reported too.
    from engine.shared import reports

    reports.start()
    if command == "season":
        from engine.season import command as season

        season.run()
    else:
        from engine.match import command as match

        match.run()


if __name__ == "__main__":
    main()
