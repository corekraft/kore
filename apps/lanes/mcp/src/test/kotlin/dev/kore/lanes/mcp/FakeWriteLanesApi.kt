package dev.kore.lanes.mcp

class FakeWriteLanesApi(private val knownTokens: Set<String>) : LanesApi {
    val calls = mutableListOf<FakeCall>()
    var writes: Int = 0
        private set
    private val storedKeys = mutableMapOf<String, String>()

    override fun send(route: ApiRoute, headers: Map<String, String>): ApiAnswer {
        calls += FakeCall(route, headers)
        val token = headers["Authorization"]?.removePrefix("Bearer ")
        if (token == null || token !in knownTokens) return ApiAnswer(401, FakeLanesApi.UNAUTHORIZED_BODY)
        val key = route.headers["Idempotency-Key"] ?: return ApiAnswer(400, MISSING_KEY_BODY)
        val content = "${route.method} ${route.path}\n${route.body}"
        storedKeys[key]?.let { first ->
            return if (first == content) answerFor(route) else ApiAnswer(400, KEY_REUSED_BODY)
        }
        storedKeys[key] = content
        writes += 1
        return answerFor(route)
    }

    private fun answerFor(route: ApiRoute): ApiAnswer =
        when {
            route.method == "PUT" && route.path.startsWith("/weights/") -> ApiAnswer(204, "")
            route.method == "PUT" && route.path.startsWith("/queues/") -> ApiAnswer(200, ORDER_BODY)
            else -> ApiAnswer(404, """{"code":"bad-request","message":"No fake answer for ${route.method} ${route.path}."}""")
        }

    data class FakeCall(val request: ApiRoute, val headers: Map<String, String>)

    companion object {
        const val ORDER_BODY = """{"product":"alpha","leaves":[7,9],"version":5}"""
        const val MISSING_KEY_BODY = """{"code":"bad-request","message":"No Idempotency-Key header."}"""
        const val KEY_REUSED_BODY = """{"code":"bad-request","message":"Refused, key reused."}"""
    }
}
