package dev.kore.lanes.mcp

class FakeClaimLanesApi(private val knownTokens: Set<String>) : LanesApi {
    val calls = mutableListOf<FakeCall>()
    var writes: Int = 0
        private set
    private val nextClaimOutcomes = mutableMapOf<String, ApiAnswer>()
    private val givenBackClaims = mutableMapOf<String, ApiAnswer>()

    override fun send(route: ApiRoute, headers: Map<String, String>): ApiAnswer {
        calls += FakeCall(route, headers)
        val token = headers["Authorization"]?.removePrefix("Bearer ")
        if (token == null || token !in knownTokens) return ApiAnswer(401, FakeLanesApi.UNAUTHORIZED_BODY)
        return when {
            route.method == "POST" && route.path == "/next-claim" -> nextClaim(route)
            route.method == "POST" && route.path.startsWith("/claims/") && route.path.endsWith("/give-back") ->
                giveBack(route, route.path.removePrefix("/claims/").removeSuffix("/give-back"))
            else -> ApiAnswer(
                404,
                """{"code":"bad-request","message":"The fake API has no answer for ${route.method} ${route.path}.","next":"Call POST /next-claim or POST /claims/{key}/give-back."}""",
            )
        }
    }

    private fun nextClaim(route: ApiRoute): ApiAnswer {
        val key = route.headers["Idempotency-Key"] ?: return ApiAnswer(400, MISSING_KEY_BODY)
        nextClaimOutcomes[key]?.let { return it }
        writes += 1
        val answer = when {
            route.body?.contains(""""product":"beta"""") == true -> ApiAnswer(409, NOT_YOUR_TURN_BODY)
            else -> ApiAnswer(201, CLAIM_BODY)
        }
        nextClaimOutcomes[key] = answer
        return answer
    }

    private fun giveBack(route: ApiRoute, claimKey: String): ApiAnswer {
        givenBackClaims[claimKey]?.let { return it }
        writes += 1
        val answer = when (claimKey) {
            "c-404" -> ApiAnswer(404, CLAIM_NOT_FOUND_BODY)
            else -> ApiAnswer(200, GIVEN_BACK_BODY)
        }
        givenBackClaims[claimKey] = answer
        return answer
    }

    data class FakeCall(val request: ApiRoute, val headers: Map<String, String>)

    companion object {
        const val CLAIM_BODY =
            """{"key":"c-123","leaf":7,"sandbox":"sbx-1","role":"worker","startedAt":"2027-01-01T09:00:00Z","endedAt":null,"endReason":null}"""

        const val GIVEN_BACK_BODY =
            """{"key":"c-123","leaf":7,"sandbox":"sbx-1","role":"worker","startedAt":"2027-01-01T09:00:00Z","endedAt":"2027-01-01T09:05:00Z","endReason":"given-back"}"""

        const val NOT_YOUR_TURN_BODY =
            """{"code":"not-your-turn","message":"It is not the turn of product beta.","next":"Call POST /next-claim for product alpha, or wait for the event slot-free.","nextProduct":"alpha","waitFor":"slot-free"}"""

        const val CLAIM_NOT_FOUND_BODY =
            """{"code":"claim-not-found","message":"No claim has the key c-404.","next":"Check the claim key with GET /claims."}"""

        const val MISSING_KEY_BODY = """{"code":"bad-request","message":"No Idempotency-Key header."}"""
    }
}
