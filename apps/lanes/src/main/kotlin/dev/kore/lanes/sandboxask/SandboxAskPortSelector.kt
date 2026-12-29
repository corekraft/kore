package dev.kore.lanes.sandboxask

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.flags.isOn
import java.net.http.HttpClient
import java.time.Duration

class SandboxAskPortSelector(
    private val flags: FlagSource,
    private val baseUrl: String,
    private val log: (String) -> Unit,
    private val connectTimeout: Duration,
    private val requestTimeout: Duration,
    private val callerSource: AgentRuntimeCallerSource = AbsentAgentRuntimeCallerSource(),
    private val portFor: (baseUrl: String, connectTimeout: Duration, requestTimeout: Duration) -> SandboxAskPort =
        { url, connect, request ->
            SandboxAskRestClient(
                url,
                HttpClient.newBuilder().connectTimeout(connect).build(),
                request,
                callerSource,
            )
        },
) {
    fun select(): SandboxAskPort {
        if (!isOn(CLAIMS_FLAG, flags)) return FakeSandboxAskPort()
        if (baseUrl.isBlank()) {
            log(
                "The agent-runtime base URL $BASE_URL_PROPERTY is absent, so Lanes refuses each sandbox ask. Set $BASE_URL_PROPERTY, then restart the service.",
            )
            return BaseUrlAbsentSandboxAskPort(BASE_URL_PROPERTY)
        }
        return portFor(baseUrl, connectTimeout, requestTimeout)
    }

    companion object {
        const val CLAIMS_FLAG = "lanes-claims"
        const val BASE_URL_PROPERTY = "lanes.agent-runtime.base-url"
    }
}
