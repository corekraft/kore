package dev.kore.agentruntime.config

import dev.kore.agentruntime.flags.CLUSTER_SUBJECT
import dev.kore.agentruntime.flags.FlagSource
import dev.kore.agentruntime.flags.SUBSTRATE
import dev.kore.agentruntime.sandbox.ExpirySweeper
import java.util.concurrent.TimeUnit
import org.slf4j.LoggerFactory
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled

@Configuration(proxyBeanMethods = false)
@EnableScheduling
class SweepSchedule(private val sweeper: ExpirySweeper, flags: FlagSource) {
    private val log = LoggerFactory.getLogger(SweepSchedule::class.java)
    private val substrate = flags.isOn(SUBSTRATE, CLUSTER_SUBJECT)

    @Scheduled(fixedDelayString = "\${agent-runtime.expiry.sweep-seconds}", timeUnit = TimeUnit.SECONDS)
    fun sweep() {
        if (!substrate) return
        sweeper.sweep().forEach { log.warn(it.message) }
    }
}
