package dev.kore.lanes.mcp

class FakeLanesApi(private val knownTokens: Set<String>) : LanesApi {
    val calls = mutableListOf<FakeCall>()

    override fun send(route: ApiRoute, headers: Map<String, String>): ApiAnswer {
        calls += FakeCall(route, headers)
        val token = headers["Authorization"]?.removePrefix("Bearer ")
        return if (token != null && token in knownTokens) {
            ApiAnswer(200, CLAIM_BODY)
        } else {
            ApiAnswer(401, UNAUTHORIZED_BODY)
        }
    }

    data class FakeCall(val route: ApiRoute, val headers: Map<String, String>)

    companion object {
        const val CLAIM_BODY = """{"id":"7","state":"open"}"""

        const val UNAUTHORIZED_BODY =
            """{"code":"unauthorized","message":"The call holds no valid token. Lanes accepts a call only when its Authorization header holds a bearer token that Lanes knows.","next":"Send the header `Authorization: Bearer <token>` with a token that Lanes accepts."}"""
    }
}

class DriftingLanesApi : LanesApi {
    private var calls = 0

    override fun send(route: ApiRoute, headers: Map<String, String>): ApiAnswer =
        ApiAnswer(200, if (calls++ == 0) "first answer" else "second answer")
}
