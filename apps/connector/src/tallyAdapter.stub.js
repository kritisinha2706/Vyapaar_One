const DISCOVERY_MESSAGE =
  'Live TallyPrime adapter is disabled: product version, backup company identity, and report definitions must be verified during Phase 0 discovery before enabling.';

function discoveryRequiredError(method) {
  const err = new Error(`[${method}] ${DISCOVERY_MESSAGE}`);
  err.code = 'DISCOVERY_REQUIRED';
  return err;
}

export function createTallyAdapter() {
  return {
    async identifyCompany() {
      throw discoveryRequiredError('identifyCompany');
    },
    async readMasters() {
      throw discoveryRequiredError('readMasters');
    },
    async readPositions(_cutoff) {
      throw discoveryRequiredError('readPositions');
    },
    async readBills(_cutoff) {
      throw discoveryRequiredError('readBills');
    },
    async readActivity(_period) {
      throw discoveryRequiredError('readActivity');
    },
    async readControls(_period) {
      throw discoveryRequiredError('readControls');
    },
  };
}
