package dev.kore.agentruntime.config

import dev.kore.agentruntime.sandbox.ExpirySweeper
import dev.kore.agentruntime.sandbox.SandboxCluster
import java.util.concurrent.TimeUnit
import org.slf4j.LoggerFactory
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled

@Configuration(proxyBeanMethods = false)
@EnableScheduling
class SweepSchedule(private val sweeper: ExpirySweeper, private val cluster: SandboxCluster) {
    private val log = LoggerFactory.getLogger(SweepSchedule::class.java)

    @Scheduled(fixedDelayString = "\${agent-runtime.expiry.sweep-seconds}", timeUnit = TimeUnit.SECONDS)
    fun sweep() {
        if (!cluster.servesStarts) return
        sweeper.sweep().forEach { log.warn(it.message) }
    }
}
