package dev.kore.grants

import dev.kore.grants.service.GrantService
import org.springframework.scheduling.annotation.Scheduled

private const val EXPIRY_INTERVAL_MILLIS = 5L * 60 * 1000

class ExpiryScheduler(private val grantService: GrantService) {
    @Scheduled(fixedRate = EXPIRY_INTERVAL_MILLIS)
    fun expireDueRequests() {
        grantService.expireDue()
    }
}
