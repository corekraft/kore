package dev.kore.agentruntime.config

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.admission.LocalAdmission
import dev.kore.agentruntime.api.AgentSandboxController
import dev.kore.agentruntime.api.Api
import dev.kore.agentruntime.api.refuses
import dev.kore.agentruntime.api.start
import dev.kore.agentruntime.cluster.KubernetesApi
import dev.kore.agentruntime.cluster.KubernetesSandboxCluster
import dev.kore.agentruntime.cluster.KubernetesTokenUnreadable
import dev.kore.agentruntime.cluster.RecordingKubernetesApi
import dev.kore.agentruntime.cluster.RestKubernetesApi
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SANDBOX_API
import dev.kore.agentruntime.identity.FakeWorkerIdentityPort
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.sandbox.FakeArchivePort
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.sandbox.SandboxSpec
import dev.kore.agentruntime.sandbox.SandboxState
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.settings.SandboxSize
import java.time.Clock
import java.util.concurrent.Executor
import org.hamcrest.Matchers.startsWith
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertInstanceOf
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.context.WebApplicationContext

@TestConfiguration(proxyBeanMethods = false)
class FakeClusterConfig {
    @Bean
    @Primary
    fun fakeKubernetesApi(): KubernetesApi = RecordingKubernetesApi().also {
        it.answers["GET $FACTORY_PODS"] = mapOf("items" to emptyList<Any>())
    }
}

private const val FACTORY_PODS = "/api/v1/namespaces/agent-sandboxes/pods?labelSelector=kore.dev%2Fsuborg%3Dfactory"

private val settings = AgentRuntimeSettings(
    sizes = AgentRuntimeSettings.Sizes(AgentRuntimeSettings.Dimensions(4, 4), AgentRuntimeSettings.Dimensions(4, 6)),
    warmPool = 2,
    quotas = mapOf("factory" to 5),
    quotasDefault = 0,
    expiry = AgentRuntimeSettings.Expiry(idleHours = 2, aliveHours = 24),
    links = AgentRuntimeSettings.Links("https://telemetry.example", "https://transcripts.example"),
    kubernetes = AgentRuntimeSettings.Kubernetes("https://kubernetes.example", "/tmp/token-file"),
    pod = AgentRuntimeSettings.Pod("agent-sandboxes", "", ""),
)

@TestConfiguration(proxyBeanMethods = false)
class FakeIdentityConfig {
    @Bean
    fun workerIdentities(): WorkerIdentityPort = FakeWorkerIdentityPort(emptySet())

    @Bean
    @Primary
    fun fakeSandboxCluster(): SandboxCluster = FakeSandboxCluster()
}

class AgentRuntimeWiringTest {
    private fun started(
        vararg fakes: Class<*>,
        args: Array<String> = emptyArray(),
        check: ConfigurableApplicationContext.() -> Unit,
    ) {
        SpringApplicationBuilder(Application::class.java, *fakes)
            .run(
                "--server.port=0",
                "--agent-runtime.kubernetes.token-file=/nonexistent/token",
                *args,
            )
            .use { it.check() }
    }

    private fun ConfigurableApplicationContext.beans(type: Class<*>): Int = getBeansOfType(type).size

    @Test
    fun `with the cluster beans faked, the application context starts and the controller bean exists`() =
        started(TestArchiveConfig::class.java, FakeClusterConfig::class.java) {
            assertEquals(1, beans(AgentSandboxController::class.java))
            assertEquals(1, beans(SweepSchedule::class.java))

            getBean(SandboxService::class.java).list("factory")

            val api = getBean(KubernetesApi::class.java) as RecordingKubernetesApi
            assertTrue(api.calls.any { it.verb == "GET" && it.path == FACTORY_PODS })
        }

    @Test
    fun `with the flag off, the warm pool starts no agent sandbox, and with the flag on it does`() {
        listOf(false to 0, true to 2).forEach { (on, warm) ->
            val cluster = FakeSandboxCluster()
            val pool = AgentRuntimeConfiguration().warmPool(
                cluster,
                settings,
                Clock.systemUTC(),
                AgentRuntimeConfiguration().sandboxIds(),
                LocalAdmission(),
                FlagSource { flag, subject -> on && flag == SANDBOX_API && subject == "warm-pool" },
            )

            assertEquals(warm, pool.refill("factory").size)
        }
    }

    @Test
    fun `the refill after a stop runs on its own thread and starts nothing while the flag is off`() {
        listOf(false to 0, true to 2).forEach { (on, warm) ->
            val cluster = FakeSandboxCluster()
            val ids = AgentRuntimeConfiguration().sandboxIds()
            val pool = AgentRuntimeConfiguration().warmPool(
                cluster,
                settings,
                Clock.systemUTC(),
                ids,
                LocalAdmission(),
                FlagSource { flag, _ -> on && flag == SANDBOX_API },
            )
            val threads = mutableListOf<Thread>()
            val service = SandboxService(
                cluster, settings, Clock.systemUTC(), ids, FakeArchivePort(), pool,
                refills = Executor { threads.add(Thread.ofVirtual().start(it)) },
            )
            val size = SandboxSize("standard", 4, 4)
            val spec = SandboxSpec("sbx-held", "factory", "a6", "agent-runtime", "sandboxes", size)
            cluster.create(spec, "session-1", Clock.systemUTC().instant())

            service.stop("sbx-held")
            threads.single().join()

            assertEquals(warm, cluster.list("factory").count { it.state == SandboxState.WARM })
        }
    }

    @Test
    fun `with Substrate off, the warm pool starts no agent sandbox`() {
        val pool = AgentRuntimeConfiguration().warmPool(
            KubernetesSandboxCluster(RecordingKubernetesApi(), settings),
            settings,
            Clock.systemUTC(),
            AgentRuntimeConfiguration().sandboxIds(),
            LocalAdmission(),
            FlagSource { flag, subject -> flag == SANDBOX_API && subject == "warm-pool" },
        )

        assertEquals(0, pool.refill("factory").size)
    }

    @Test
    fun `the service uses KubernetesSandboxCluster over RestKubernetesApi`() =
        started(TestArchiveConfig::class.java) {
            assertInstanceOf(KubernetesSandboxCluster::class.java, getBean(SandboxCluster::class.java))
            assertInstanceOf(RestKubernetesApi::class.java, getBean(KubernetesApi::class.java))
            assertThrows(KubernetesTokenUnreadable::class.java) {
                getBean(SandboxService::class.java).list("factory")
            }
        }

    @Test
    fun `with no fake, the service starts and refuses every caller`() =
        started() {
            val mvc = MockMvcBuilders.webAppContextSetup(this as WebApplicationContext).build()

            Api(mvc, getBean(SandboxService::class.java)).start().refuses(
                401,
                "CALLER_UNKNOWN",
                "The service cannot tell who calls, because its caller check is off. Ask the owner of " +
                    "agent-runtime to set agent-runtime.caller-tokens.issuer and jwk-set-uri, and to turn on the " +
                    "flag agent-runtime.caller-tokens.",
            )
        }

    @Test
    fun `the wired service takes the realm from its settings and asks for a token`() =
        started(
            args = arrayOf(
                "--agent-runtime.caller-tokens.issuer=https://keycloak.invalid/realms/platform",
                "--agent-runtime.caller-tokens.jwk-set-uri=https://keycloak.invalid/certs",
            ),
        ) {
            val mvc = MockMvcBuilders.webAppContextSetup(this as WebApplicationContext).build()

            Api(mvc, getBean(SandboxService::class.java)).start()
                .andExpect(jsonPath("$.message", startsWith("The call has no token.")))
        }

    @Test
    fun `with no Grants base address, the context holds no worker identity port`() =
        started() {
            assertEquals(0, getBeanNamesForType(WorkerIdentityPort::class.java).size)
        }

    @Test
    fun `with an identity port, a start through the wired service gives the sandbox an identity`() =
        started(TestArchiveConfig::class.java, FakeIdentityConfig::class.java) {
            val view = getBean(SandboxService::class.java)
                .start(SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", false))

            val identities = getBean(WorkerIdentityPort::class.java) as FakeWorkerIdentityPort
            assertTrue(identities.isActive("worker-${view.id}"))
        }
}
