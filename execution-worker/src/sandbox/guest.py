import sys, json
program = json.load(sys.stdin)
print("ready", flush=True)
scope = {"__name__": "submission"}
exec(compile(program["source"], "submission.py", "exec"), scope)
result = scope["solve"](*program["args"])
print(json.dumps(result, allow_nan=False))
