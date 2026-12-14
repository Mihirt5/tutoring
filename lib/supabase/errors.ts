export function authErrorMessage(error: { message: string; status?: number; name?: string }) {
  if (error.status === 0 || (error.status ?? 0) >= 500 || /fetch|network|connect|timeout|retryable/i.test(`${error.name} ${error.message}`)) {
    return "Login service is temporarily unavailable. Please try again later.";
  }
  return error.message;
}
