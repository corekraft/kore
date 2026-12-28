package dev.kore.lanes.consent

import com.fasterxml.jackson.databind.ObjectMapper
import java.io.File
import java.time.Instant

object ConsentConfigReader {
    private val objectMapper = ObjectMapper()

    fun read(filePath: String): Map<String, ConsentConfig> {
        return try {
            val file = File(filePath)
            if (!file.exists() || !file.isFile) {
                return emptyMap()
            }

            val jsonMap = objectMapper.readValue(file, Map::class.java) as? Map<String, Any>
                ?: return emptyMap()

            val result = mutableMapOf<String, ConsentConfig>()
            for ((number, value) in jsonMap) {
                val configData = value as? Map<String, Any> ?: continue

                val clientIds = (configData["clientIds"] as? List<String>) ?: continue
                val highest = (configData["highest"] as? Number)?.toInt() ?: continue
                val startTimeStr = configData["startTime"] as? String ?: continue
                val endTimeStr = configData["endTime"] as? String ?: continue

                if (highest > 25 || highest < 1) {
                    continue
                }

                try {
                    val startTime = Instant.parse(startTimeStr)
                    val endTime = Instant.parse(endTimeStr)

                    if (!isConsentValid(startTime, endTime)) {
                        continue
                    }

                    result[number] = ConsentConfig(
                        consentNumber = number,
                        clientIds = clientIds,
                        highest = highest,
                        startTime = startTime,
                        endTime = endTime
                    )
                } catch (e: Exception) {
                    continue
                }
            }

            result
        } catch (e: Exception) {
            emptyMap()
        }
    }

    private fun isConsentValid(startTime: Instant, endTime: Instant): Boolean {
        val durationSeconds = endTime.epochSecond - startTime.epochSecond
        val sevenDaysInSeconds = 7L * 24 * 60 * 60
        return durationSeconds <= sevenDaysInSeconds && durationSeconds > 0
    }
}
