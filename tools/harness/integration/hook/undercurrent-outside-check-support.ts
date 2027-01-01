export interface Reply {
  readonly body?: string;
  readonly output?: string;
  readonly exit?: number;
}

export interface Replies {
  readonly frontend?: Reply;
  readonly bff?: Reply;
}

const BFF_BODY = '{"status":"UP"}';

const quote = (value: string): string => `'${value.replaceAll("'", `'\\''`)}'`;

export function curlStub(replies: Replies): string {
  const frontend = {
    body: "",
    output: "200 0.142",
    exit: 0,
    ...replies.frontend,
  };
  const bff = {
    body: BFF_BODY,
    output: "200 0.142",
    exit: 0,
    ...replies.bff,
  };
  return `out=""
url=""
while [ $# -gt 0 ]; do
  case "$1" in
    -o) out="$2"; shift 2 ;;
    -w|--max-time) shift 2 ;;
    -sS) shift ;;
    *) url="$1"; shift ;;
  esac
done
printf '%s\\n' "$url" >> "$CURL_CALLS"
case "$url" in
  */healthz)
    body=${quote(frontend.body)}
    output=${quote(frontend.output)}
    exit_code=${frontend.exit}
    ;;
  */api/health)
    body=${quote(bff.body)}
    output=${quote(bff.output)}
    exit_code=${bff.exit}
    ;;
  *) exit 2 ;;
esac
if [ -n "$out" ] && [ "$out" != "/dev/null" ]; then
  printf '%s' "$body" > "$out"
fi
printf '%s' "$output"
exit "$exit_code"`;
}

export const flagContent = (on: boolean): string =>
  Buffer.from(
    JSON.stringify({ flags: { "undercurrent.outside-check": on } }),
  ).toString("base64");
