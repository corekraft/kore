package dev.kore.agentruntime.config

import dev.kore.agentruntime.Application
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.TRANSCRIPT_VOLUME
import dev.kore.agentruntime.sandbox.AdmissionRefused
import dev.kore.agentruntime.sandbox.SandboxRequest
import dev.kore.agentruntime.sandbox.SandboxService
import dev.kore.agentruntime.settings.AgentRuntimeSettings
import dev.kore.agentruntime.transcript.TRANSCRIPT_DISK_FULL
import dev.kore.agentruntime.transcript.TranscriptFileStore
import dev.kore.agentruntime.transcript.TranscriptVolume
import java.nio.file.Path
import java.util.concurrent.atomic.AtomicInteger
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.builder.SpringApplicationBuilder
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.ConfigurableApplicationContext
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary

@TestConfiguration(proxyBeanMethods = false)
class TranscriptVolumeOff {
    @Bean
    @Primary
    fun transcriptVolumeOffFlags(): FlagSource = FlagSource { _, _ -> false }
}

@TestConfiguration(proxyBeanMethods = false)
class TranscriptVolumeOn {
    @Bean
    @Primary
    fun transcriptVolumeOnFlags(): FlagSource = FlagSource { flag, _ -> flag == TRANSCRIPT_VOLUME }
}

@TestConfiguration(proxyBeanMethods = false)
class CountingTranscriptVolume {
    @Bean
    @Primary
    fun countingVolume(flags: FlagSource, settings: AgentRuntimeSettings): TranscriptVolume =
        TranscriptVolume(flags, Path.of(settings.transcripts.directory), settings.links.transcriptBase) {
            stores.incrementAndGet()
            TranscriptFileStore(Path.of(settings.transcripts.directory), settings.links.transcriptBase, usableSpace = { 0L })
        }

    companion object {
        val stores = AtomicInteger()
    }
}

class TranscriptVolumeWiringTest {
    @TempDir
    lateinit var directory: Path

    private val unmarked = SandboxRequest("factory", "a6", "agent-runtime", "trial", "session-1", false)

    private fun started(vararg fakes: Class<*>, check: ConfigurableApplicationContext.() -> Unit) {
        SpringApplicationBuilder(Application::class.java, TestArchiveConfig::class.java, *fakes)
            .run(
                "--server.port=0",
                "--agent-runtime.kubernetes.token-file=/nonexistent/token",
                "--agent-runtime.transcripts.directory=$directory",
            )
            .use { it.check() }
    }

    @Test
    fun `with the transcript volume flag off, a start through the wired service makes no transcript store`() {
        CountingTranscriptVolume.stores.set(0)

        started(TranscriptVolumeOff::class.java, CountingTranscriptVolume::class.java, FakeIdentityConfig::class.java) {
            val view = getBean(SandboxService::class.java).start(unmarked)

            assertEquals("factory", view.suborg)
            assertEquals(0, CountingTranscriptVolume.stores.get())
        }
    }

    @Test
    fun `with the transcript volume flag on, a full transcript volume refuses a start through the wired service`() {
        CountingTranscriptVolume.stores.set(0)

        started(TranscriptVolumeOn::class.java, CountingTranscriptVolume::class.java, FakeIdentityConfig::class.java) {
            val refused = assertThrows(AdmissionRefused::class.java) {
                getBean(SandboxService::class.java).start(unmarked)
            }

            assertEquals(TRANSCRIPT_DISK_FULL, refused.code)
            assertEquals(1, CountingTranscriptVolume.stores.get())
        }
    }
}
