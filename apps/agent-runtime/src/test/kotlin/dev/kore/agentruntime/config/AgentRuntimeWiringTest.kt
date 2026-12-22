package dev.kore.agentruntime.config

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.identity.WorkerIdentityPort
import dev.kore.agentruntime.identity.FakeWorkerIdentityPort
import dev.kore.agentruntime.api.AgentSandboxController
import dev.kore.agentruntime.api.Api
import dev.kore.agentruntime.api.refuses
import dev.kore.agentruntime.api.start
import dev.kore.agentruntime.cluster.KubernetesApi
import dev.kore.agentruntime.cluster.KubernetesSandboxCluster
import dev.kore.agentruntime.cluster.KubernetesTokenUnreadable
import dev.kore.agentruntime.cluster.RecordingKubernetesApi
import dev.kore.agentruntime.cluster.RestKubernetesApi
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.SandboxCluster
import dev.kore.agentruntime.sandbox.SandboxService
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

@TestConfiguration(proxyBeanMethods = false)
class FakeIdentityConfig {
    @Bean
    fun workerIdentities(): WorkerIdentityPort = FakeWorkerIdentityPort(emptySet())

    @Bean
    @Primary
    fun fakeSandboxCluster(): SandboxCluster = FakeSandboxCluster()
}

class AgentRuntimeWiringTest {
    private fun started(flag: Boolean, vararg fakes: Class<*>, check: ConfigurableApplicationContext.() -> Unit) {
        SpringApplicationBuilder(Application::class.java, *fakes)
            .run(
                "--server.port=0",
                "--agent-runtime.api.enabled=$flag",
                "--agent-runtime.kubernetes.token-file=/nonexistent/token",
            )
            .use { it.check() }
    }

    private fun ConfigurableApplicationContext.beans(type: Class<*>): Int = getBeansOfType(type).size

    @Test
    fun `with the flag on and the cluster beans faked, the application context starts and the controller bean exists`() =
        started(true, TestArchiveConfig::class.java, FakeClusterConfig::class.java) {
            assertEquals(1, beans(AgentSandboxController::class.java))
            assertEquals(1, beans(SweepSchedule::class.java))

            getBean(SandboxService::class.java).list("factory")

            val api = getBean(KubernetesApi::class.java) as RecordingKubernetesApi
            assertTrue(api.calls.any { it.verb == "GET" && it.path == FACTORY_PODS })
        }

    @Test
    fun `with the flag off, no controller bean and no sweeper bean exists`() =
        started(false, TestArchiveConfig::class.java) {
            assertEquals(0, beans(AgentSandboxController::class.java))
            assertEquals(0, beans(ExpirySweeper::class.java))
            assertEquals(0, beans(SweepSchedule::class.java))
            assertEquals(0, beans(SandboxService::class.java))
        }

    @Test
    fun `the service uses KubernetesSandboxCluster over RestKubernetesApi`() =
        started(true, TestArchiveConfig::class.java) {
            assertInstanceOf(KubernetesSandboxCluster::class.java, getBean(SandboxCluster::class.java))
            assertInstanceOf(RestKubernetesApi::class.java, getBean(KubernetesApi::class.java))
            assertThrows(KubernetesTokenUnreadable::class.java) {
                getBean(SandboxService::class.java).list("factory")
            }
        }

    @Test
    fun `with the flag on and no fake, the service starts and refuses every caller`() =
        started(true) {
            val mvc = MockMvcBuilders.webAppContextSetup(this as WebApplicationContext).build()

            Api(mvc, getBean(SandboxService::class.java)).start().refuses(
                401,
                "CALLER_UNKNOWN",
                "The service cannot tell who calls, because no caller check is set. " +
                    "Ask the owner of agent-runtime to add the caller check before you call this API.",
            )
        }

    @Test
    fun `with an identity port, a start through the wired service gives the sandbox an identity`() =
        started(true, TestArchiveConfig::class.java, FakeIdentityConfig::class.java) {
            val view = getBean(SandboxService::class.java)
                .start(SandboxRequest("factory", "a6", "agent-runtime", "sandboxes", "session-1", false))

            val identities = getBean(WorkerIdentityPort::class.java) as FakeWorkerIdentityPort
            assertTrue(identities.isActive("worker-${view.id}"))
        }
}
