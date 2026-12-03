package envoy.authz

import rego.v1

default allow := false

_xfcc := input.attributes.request.http.headers["x-forwarded-client-cert"]

source_principal := principal if {
  is_string(_xfcc)
  matches := regex.find_all_string_submatch_n(`(?:^|;)URI=([^;,]+)`, _xfcc, 1)
  principal := matches[0][1]
  regex.match(`^spiffe://cluster\.local/ns/[^/]+/sa/[^/]+$`, principal)
}

allow if {
  input.attributes.request.http.path == "/api/protected"
  input.attributes.request.http.headers["x-kore-authenticated-role"] == "developer"
  source_principal
}
