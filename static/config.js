export const DEV_MODE = false;

export function logger(...args) {
  if (DEV_MODE) {
    console.log(...args);
  }
}

export const AppConfig = {
  IDENTIFIER_KEY: 'SSTpIdKey' 
};

export const SSTpIdKeyFormat = "PatientId_VisitId_OpdIpd";
