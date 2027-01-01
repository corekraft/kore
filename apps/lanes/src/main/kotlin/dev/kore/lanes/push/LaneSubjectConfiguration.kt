package dev.kore.lanes.push

import dev.kore.lanes.flags.FlagSource
import dev.kore.lanes.line.LineFieldsReader
import dev.kore.lanes.line.RequestSource
import java.time.Instant
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.scheduling.annotation.EnableScheduling

@EnableScheduling
@Configuration(proxyBeanMethods = false)
class LaneSubjectConfiguration {
    @Bean
    fun laneSubjectPushJob(
        flags: FlagSource,
        requests: RequestSource,
        port: LaneSubjectPort,
        lineFields: LineFieldsReader,
    ): LaneSubjectPushJob {
        val log = LoggerFactory.getLogger("dev.kore.lanes.push")
        return LaneSubjectPushJob(
            flags = flags,
            requests = requests,
            port = port,
            now = { Instant.now() },
            log = { line -> log.info(line) },
            fieldsFor = lineFields::fieldsFor,
        )
    }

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
