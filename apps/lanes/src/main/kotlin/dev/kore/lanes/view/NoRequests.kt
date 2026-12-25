package dev.kore.lanes.view

import dev.kore.lanes.line.RequestRead
import dev.kore.lanes.line.RequestSource

object NoRequests : RequestSource {
    override fun read(): RequestRead = RequestRead.Done(emptyList())
}
