package dev.kore.bff.flags

import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.nio.file.Path
import java.time.Instant

@Configuration
class FlagReaderConfiguration {
    @Bean
    fun flagReader(@Value("\${kore.flags.directory:/etc/kore/flags}") directory: String): FlagReader =
        FlagReader(Path.of(directory)) { Instant.now() }
}
