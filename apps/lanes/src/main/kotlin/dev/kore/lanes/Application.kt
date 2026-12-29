package dev.kore.lanes

import org.slf4j.LoggerFactory
import org.springframework.boot.SpringApplication
import org.springframework.boot.autoconfigure.SpringBootApplication

@SpringBootApplication class Application

fun main(args: Array<String>) {
    SpringApplication.run(arrayOf(Application::class.java), args)
    val log = LoggerFactory.getLogger("dev.kore.lanes.startup")
    log.warn("Weights, events and the queue order of Lanes live in memory until ticket 8624 lands. A restart loses them.")
}
