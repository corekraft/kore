package dev.kore.lanes.wayfinder.accept

import dev.kore.lanes.api.ErrorBody
import org.springframework.stereotype.Component

@Component
class FilesRule : AcceptRule {
    override fun refusalOf(slice: SliceText): ErrorBody? =
        if (slice.files.isEmpty()) {
            ErrorBody(
                "no-files",
                "The slice lists no files, so Lanes cannot tell which files the work changes.",
                "Add the section `Files` to the ticket, with the path of each file the slice changes, then send the call again with those paths in the field `files`.",
            )
        } else {
            null
        }
}
