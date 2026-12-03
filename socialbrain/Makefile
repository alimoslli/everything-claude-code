.PHONY: install demo test lint benchmark clean

install:
	python -m venv .venv && . .venv/bin/activate && pip install -e ".[dev]"

demo:
	. .venv/bin/activate && socialbrain demo

test:
	. .venv/bin/activate && python -m pytest

lint:
	. .venv/bin/activate && ruff check src tests

benchmark:
	. .venv/bin/activate && socialbrain benchmark --learning --save && socialbrain resilience --save

clean:
	rm -rf data
