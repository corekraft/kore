package dev.kore.flagger.persistence

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

@Configuration
class Clocks {
    @Bean
    fun clock(): Clock = Clock.systemUTC()
}
