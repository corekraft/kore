package dev.kore.lanes.lane_records

import dev.kore.lanes.api.ErrorBody

class InvalidUpdateRequest(val error: ErrorBody) : RuntimeException(error.message)
