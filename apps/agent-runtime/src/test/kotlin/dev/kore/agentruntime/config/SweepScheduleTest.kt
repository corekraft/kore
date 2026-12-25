package dev.kore.agentruntime.config

import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.FakeSandboxCluster
import dev.kore.agentruntime.sandbox.SandboxCluster
import java.time.Duration
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.Mockito
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer
import org.springframework.boot.test.context.runner.ApplicationContextRunner
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.scheduling.config.FixedDelayTask
import org.springframework.scheduling.config.ScheduledTaskHolder

@ExtendWith(OutputCaptureExtension::class)
class SweepScheduleTest {
    private val sweeper = Mockito.mock(ExpirySweeper::class.java)

    private fun runner(substrate: Boolean = true) = ApplicationContextRunner()
        .withInitializer(ConfigDataApplicationContextInitializer())
        .withBean(ExpirySweeper::class.java, { sweeper })
        .withBean(SandboxCluster::class.java, {
            if (substrate) FakeSandboxCluster() else object : SandboxCluster by FakeSandboxCluster() {
                override val servesStarts = false
            }
        })
        .withUserConfiguration(SweepSchedule::class.java)

    @Test
    fun `the sweeper runs on the interval agent-runtime-expiry-sweep-seconds (default 60)`(
        output: CapturedOutput,
    ) {
        Mockito.`when`(sweeper.sweep()).thenReturn(listOf(ArchiveNotConfirmed("sandbox-7", "the store is down")))

        runner().run { context ->
            val tasks = context.getBean(ScheduledTaskHolder::class.java).scheduledTasks.map { it.task }
            assertEquals(listOf(Duration.ofSeconds(60)), tasks.map { (it as FixedDelayTask).intervalDuration })
        }
        runner()
            .withPropertyValues("agent-runtime.expiry.sweep-seconds=1")
            .run {
                Mockito.verify(sweeper, Mockito.timeout(10_000).atLeast(3)).sweep()
            }

        assertTrue(output.all.contains("archive not confirmed for sandbox-7"))
    }

    @Test
    fun `the sweep logs an archive that is not confirmed with no reason from the archive`(output: CapturedOutput) {
        Mockito.`when`(sweeper.sweep()).thenReturn(listOf(ArchiveNotConfirmed("sandbox-7", "made-up-value")))

        runner()
            .withPropertyValues("agent-runtime.expiry.sweep-seconds=1")
            .run {
                Mockito.verify(sweeper, Mockito.timeout(10_000).atLeast(3)).sweep()
            }

        assertTrue(output.all.contains("archive not confirmed for sandbox-7"), output.all)
        assertFalse(output.all.contains("made-up-value"), output.all)
    }

    @Test
    fun `with an adapter that serves no starts, the sweep asks nothing of the agent sandboxes`() {
        runner(substrate = false).run { context -> context.getBean(SweepSchedule::class.java).sweep() }

        Mockito.verifyNoInteractions(sweeper)
    }
}
