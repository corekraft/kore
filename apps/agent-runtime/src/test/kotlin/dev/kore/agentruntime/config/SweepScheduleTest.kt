package dev.kore.agentruntime.config

import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.sandbox.ArchiveNotConfirmed
import dev.kore.agentruntime.sandbox.ExpirySweeper
import java.time.Duration
import org.junit.jupiter.api.Assertions.assertEquals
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
        .withBean(FlagSource::class.java, { FlagSource { flag, _ -> substrate && flag == SUBSTRATE } })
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
    fun `with Substrate off, the sweep asks nothing of the agent sandboxes`() {
        runner(substrate = false).run { context -> context.getBean(SweepSchedule::class.java).sweep() }

        Mockito.verifyNoInteractions(sweeper)
    }

    @Test
    fun `a Substrate flag that changes while the service runs does not stop the sweep`() {
        var substrate = true
        val changing = ApplicationContextRunner()
            .withInitializer(ConfigDataApplicationContextInitializer())
            .withBean(ExpirySweeper::class.java, { sweeper })
            .withBean(FlagSource::class.java, { FlagSource { flag, _ -> substrate && flag == SUBSTRATE } })
            .withUserConfiguration(SweepSchedule::class.java)

        changing.run { context ->
            substrate = false
            context.getBean(SweepSchedule::class.java).sweep()
        }

        Mockito.verify(sweeper, Mockito.atLeast(1)).sweep()
    }
}
