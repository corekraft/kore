package dev.kore.lanes.push

import dev.kore.lanes.flags.FlagSource
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration(proxyBeanMethods = false)
class LaneSubjectConfiguration {
    @Bean
    fun laneSubjectPort(
        flags: FlagSource,
        @Value("\${lanes.undercurrent.base:}") baseUrl: String,
        @Value("\${lanes.undercurrent.token-file:}") tokenFile: String,
    ): LaneSubjectPort {
        val log = LoggerFactory.getLogger("dev.kore.lanes.push")
        return FlagGatedLaneSubjectPort(flags) {
            UndercurrentLaneSubjectAdapter(baseUrl, tokenFile, flags, log = { message -> log.info(message) })
        }
    }
}
