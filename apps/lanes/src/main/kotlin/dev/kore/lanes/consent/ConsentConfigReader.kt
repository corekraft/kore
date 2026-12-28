package dev.kore.lanes.consent

import com.fasterxml.jackson.core.JsonParseException
import com.fasterxml.jackson.databind.JsonMappingException
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import java.io.FileNotFoundException
import java.time.Instant
import java.time.format.DateTimeParseException

object ConsentConfigReader {
    private val objectMapper = ObjectMapper()

    fun read(filePath: String): Map<String, ConsentConfig> {
        return try {
            val file = File(filePath)
            if (!file.exists() || !file.isFile) {
                return emptyMap()
            }

            val jsonMap = try {
                objectMapper.readValue(file, Map::class.java) as? Map<String, Any>
                    ?: return emptyMap()
            } catch (e: JsonParseException) {
                System.err.println("Failed to parse consent config file at $filePath: ${e.message}")
                return emptyMap()
            } catch (e: JsonMappingException) {
                System.err.println("Failed to map consent config file at $filePath: ${e.message}")
                return emptyMap()
            }

            val result = mutableMapOf<String, ConsentConfig>()
            for ((number, value) in jsonMap) {
                val configData = value as? Map<String, Any> ?: continue

                val clientIds = (configData["clientIds"] as? List<String>) ?: continue
                val highest = (configData["highest"] as? Number)?.toInt() ?: continue
                val startTimeStr = configData["startTime"] as? String ?: continue
                val endTimeStr = configData["endTime"] as? String ?: continue

                if (highest > 25 || highest < 1) {
                    System.err.println("Consent $number has invalid highest value: $highest (must be between 1 and 25)")
                    continue
                }

                try {
                    val startTime = Instant.parse(startTimeStr)
                    val endTime = Instant.parse(endTimeStr)

                    if (!isConsentValid(startTime, endTime)) {
                        System.err.println("Consent $number has invalid time range: start=$startTimeStr, end=$endTimeStr (exceeds 7 days)")
                        continue
                    }

                    result[number] = ConsentConfig(
                        consentNumber = number,
                        clientIds = clientIds,
                        highest = highest,
                        startTime = startTime,
                        endTime = endTime
                    )
                } catch (e: DateTimeParseException) {
                    System.err.println("Consent $number has invalid time format: ${e.message}")
                    continue
                }
            }

            result
        } catch (e: FileNotFoundException) {
            System.err.println("Consent config file not found at $filePath: ${e.message}")
            emptyMap()
        } catch (e: Exception) {
            System.err.println("Error reading consent config file at $filePath: ${e.message}")
            emptyMap()
        }
    }

    private fun isConsentValid(startTime: Instant, endTime: Instant): Boolean {
        val durationSeconds = endTime.epochSecond - startTime.epochSecond
        val sevenDaysInSeconds = 7L * 24 * 60 * 60
        return durationSeconds <= sevenDaysInSeconds && durationSeconds > 0
    }
}
