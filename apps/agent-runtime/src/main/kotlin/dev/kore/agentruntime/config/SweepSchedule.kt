package dev.kore.agentruntime.config

import dev.kore.agentruntime.sandbox.ExpirySweeper
import java.util.concurrent.TimeUnit
import org.slf4j.LoggerFactory
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling
import org.springframework.scheduling.annotation.Scheduled

@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty(name = ["agent-runtime.api.enabled"], havingValue = "true")
class SweepSchedule(private val sweeper: ExpirySweeper) {
    private val log = LoggerFactory.getLogger(SweepSchedule::class.java)

    @Scheduled(fixedDelayString = "\${agent-runtime.expiry.sweep-seconds}", timeUnit = TimeUnit.SECONDS)
    fun sweep() {
        sweeper.sweep().forEach { log.warn(it.message) }
    }
}
