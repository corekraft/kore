package dev.kore.bff.flags

import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RestController

@RestController
class FlagsController(private val reader: FlagReader) {
    @GetMapping("/api/flags")
    fun flags(): Map<String, Boolean> = reader.states()
}
