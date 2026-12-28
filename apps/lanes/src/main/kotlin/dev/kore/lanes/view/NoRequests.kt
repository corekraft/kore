package dev.kore.lanes.view

import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource
import java.time.Instant

object NoRequests : RequestSource {
    override fun read(): RequestRead = RequestRead.Done(emptyList(), Instant.now())
}
