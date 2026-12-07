from enum import StrEnum


class AgentState(StrEnum):
    UNDERSTAND = "UNDERSTAND"
    PLAN = "PLAN"
    WAITING_FOR_APPROVAL = "WAITING_FOR_APPROVAL"
    ACT = "ACT"
    CHECK = "CHECK"
    WAITING_FOR_EXTERNAL_RESPONSE = "WAITING_FOR_EXTERNAL_RESPONSE"
    COMPLETED = "COMPLETED"
    ESCALATED = "ESCALATED"
    FAILED = "FAILED"


TERMINAL_STATES: frozenset[AgentState] = frozenset(
    {
        AgentState.COMPLETED,
        AgentState.ESCALATED,
        AgentState.FAILED,
    }
)

ALLOWED_AGENT_TRANSITIONS: dict[AgentState, frozenset[AgentState]] = {
    AgentState.UNDERSTAND: frozenset(
        {
            AgentState.PLAN,
            AgentState.WAITING_FOR_EXTERNAL_RESPONSE,
            AgentState.ESCALATED,
            AgentState.FAILED,
        }
    ),
    AgentState.PLAN: frozenset(
        {
            AgentState.WAITING_FOR_APPROVAL,
            AgentState.ACT,
            AgentState.WAITING_FOR_EXTERNAL_RESPONSE,
            AgentState.ESCALATED,
            AgentState.COMPLETED,
            AgentState.FAILED,
        }
    ),
    AgentState.WAITING_FOR_APPROVAL: frozenset(
        {
            AgentState.ACT,
            AgentState.FAILED,
            AgentState.ESCALATED,
        }
    ),
    AgentState.ACT: frozenset(
        {
            AgentState.CHECK,
            AgentState.FAILED,
            AgentState.ESCALATED,
        }
    ),
    AgentState.CHECK: frozenset(
        {
            AgentState.COMPLETED,
            AgentState.PLAN,
            AgentState.WAITING_FOR_EXTERNAL_RESPONSE,
            AgentState.ESCALATED,
            AgentState.FAILED,
        }
    ),
    AgentState.WAITING_FOR_EXTERNAL_RESPONSE: frozenset(
        {
            AgentState.CHECK,
            AgentState.PLAN,
            AgentState.ESCALATED,
            AgentState.FAILED,
        }
    ),
    AgentState.COMPLETED: frozenset(),
    AgentState.ESCALATED: frozenset(),
    AgentState.FAILED: frozenset(),
}


class AgentTransitionError(ValueError):
    """Raised when an invalid agent state transition is attempted."""

    def __init__(self, from_state: str, to_state: str) -> None:
        self.from_state = from_state
        self.to_state = to_state
        super().__init__(
            f"Invalid agent state transition from '{from_state}' to '{to_state}'."
        )


def validate_transition(
    from_state: AgentState | str, to_state: AgentState | str
) -> AgentState:
    """Validate and return target AgentState or raise AgentTransitionError."""
    try:
        source = AgentState(from_state)
        target = AgentState(to_state)
    except ValueError as exc:
        raise AgentTransitionError(str(from_state), str(to_state)) from exc

    if target not in ALLOWED_AGENT_TRANSITIONS[source]:
        raise AgentTransitionError(source.value, target.value)

    return target
