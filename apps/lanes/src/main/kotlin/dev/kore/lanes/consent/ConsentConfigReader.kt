package dev.kore.lanes.consent

import com.fasterxml.jackson.core.JsonParseException
import com.fasterxml.jackson.databind.JsonMappingException
import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.time.Instant
import java.time.format.DateTimeParseException

object ConsentConfigReader {
    private val objectMapper = ObjectMapper()

    fun read(filePath: String): Map<String, ConsentConfig> {
        return try {
            val file = File(filePath)
            if (!file.exists() || !file.isFile) {
                System.err.println("Consent config file does not exist or is not a file at $filePath. Fix: provide a valid consent config file at $filePath")
                return emptyMap()
            }

            val jsonMap = try {
                objectMapper.readValue(file, Map::class.java) as? Map<String, Any>
                    ?: run {
                        System.err.println("Consent config file at $filePath does not contain a valid JSON object. Fix: ensure the JSON file contains a valid JSON object with consent configurations")
                        return emptyMap()
                    }
            } catch (e: JsonParseException) {
                System.err.println("Failed to parse consent config file at $filePath: ${e.message}. Fix: ensure the JSON file is valid JSON syntax")
                return emptyMap()
            } catch (e: JsonMappingException) {
                System.err.println("Failed to map consent config file at $filePath: ${e.message}. Fix: make the root of the file a JSON object that maps each consent number to its consent entry")
                return emptyMap()
            }

            val result = mutableMapOf<String, ConsentConfig>()
            for ((number, value) in jsonMap) {
                val configData = value as? Map<String, Any> ?: run {
                    System.err.println("Consent $number is not a JSON object in $filePath. Fix: ensure each consent entry in the file is a JSON object")
                    continue
                }

                val clientIds = (configData["clientIds"] as? List<String>) ?: run {
                    System.err.println("Consent $number is missing or has invalid clientIds in $filePath. Fix: add a clientIds array with valid client IDs to the consent entry")
                    continue
                }
                val highest = (configData["highest"] as? Number)?.toInt() ?: run {
                    System.err.println("Consent $number is missing or has invalid highest in $filePath. Fix: set highest to a number from 1 to 25 in the consent entry")
                    continue
                }
                val startTimeStr = configData["startTime"] as? String ?: run {
                    System.err.println("Consent $number is missing or has invalid startTime in $filePath. Fix: add a startTime field with a valid ISO-8601 timestamp")
                    continue
                }
                val endTimeStr = configData["endTime"] as? String ?: run {
                    System.err.println("Consent $number is missing or has invalid endTime in $filePath. Fix: add an endTime field with a valid ISO-8601 timestamp")
                    continue
                }

                if (highest > 25 || highest < 1) {
                    System.err.println("Consent $number has invalid highest value: $highest (must be between 1 and 25) in $filePath. Fix: set highest to a number from 1 to 25 in the consent entry")
                    continue
                }

                try {
                    val startTime = Instant.parse(startTimeStr)
                    val endTime = Instant.parse(endTimeStr)

                    if (!isConsentValid(startTime, endTime)) {
                        System.err.println("Consent $number has invalid time range in $filePath: endTime must be after startTime and at most 7 days after it (start=$startTimeStr, end=$endTimeStr). Fix: ensure endTime is after startTime and at most 7 days after it")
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
                    System.err.println("Consent $number has invalid time format in $filePath: ${e.message}. Fix: ensure startTime and endTime are valid ISO-8601 timestamps")
                    continue
                }
            }

            result
        } catch (e: FileNotFoundException) {
            System.err.println("Consent config file not found at $filePath: ${e.message}. Fix: provide a valid file path to the consent config file")
            emptyMap()
        } catch (e: IOException) {
            System.err.println("Error reading consent config file at $filePath: ${e.message}. Fix: ensure the file at $filePath is readable")
            emptyMap()
        }
    }

    private fun isConsentValid(startTime: Instant, endTime: Instant): Boolean {
        val durationSeconds = endTime.epochSecond - startTime.epochSecond
        val sevenDaysInSeconds = 7L * 24 * 60 * 60
        return durationSeconds <= sevenDaysInSeconds && durationSeconds > 0
    }
}
