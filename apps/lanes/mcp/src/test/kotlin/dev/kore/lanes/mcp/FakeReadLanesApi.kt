package dev.kore.lanes.mcp

class FakeReadLanesApi(private val knownTokens: Set<String>) : LanesApi {
    val calls = mutableListOf<FakeCall>()

    override fun send(route: ApiRoute, headers: Map<String, String>): ApiAnswer {
        calls += FakeCall(route, headers)
        val token = headers["Authorization"]?.removePrefix("Bearer ")
        if (token == null || token !in knownTokens) {
            return ApiAnswer(401, FakeLanesApi.UNAUTHORIZED_BODY)
        }
        return when (route) {
            ApiRoute("GET", "/weights") -> ApiAnswer(200, WEIGHTS_BODY)
            ApiRoute("GET", "/queues/alpha") -> ApiAnswer(200, QUEUE_BODY)
            else -> ApiAnswer(
                404,
                """{"code":"bad-request","message":"The fake API has no answer for ${route.method} ${route.path}.","next":"Call GET /weights or GET /queues/alpha."}""",
            )
        }
    }

    data class FakeCall(val route: ApiRoute, val headers: Map<String, String>)

    companion object {
        const val WEIGHTS_BODY =
            """[{"product":"alpha","weight":2,"share":1.0,"realShare":0.5,"version":3}]"""

        const val QUEUE_BODY =
            """{"product":"alpha","leaves":[7,9],"version":4,"missingLabels":[],"roundAgeSeconds":12}"""
    }
}
