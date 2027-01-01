/**
 * daemon 能力（capability）常量（shared 模块）。
 */

const DaemonCapability = {
  BASE: "base",
  FLYSHOP_PACKAGES: "packages",
  FLYSHOP_BRAND: "brand",
  FILE_DOWNLOAD_REVOCATION: "file_download_revocation",
  FILE_UPLOAD_REVOCATION: "file_upload_revocation",
  ACCESS_GRANT_REVOCATION: "access_grant_revocation",
  FILE_DOWNLOAD_TICKET_STATUS: "file_download_ticket_status",
} as const;

const FLYSHOP_BRAND_ID = "flyshop";
const FLYSHOP_CAPABILITIES = [
  DaemonCapability.BASE,
  DaemonCapability.FLYSHOP_PACKAGES,
  DaemonCapability.FLYSHOP_BRAND,
  DaemonCapability.FILE_DOWNLOAD_REVOCATION,
  DaemonCapability.FILE_UPLOAD_REVOCATION,
  DaemonCapability.ACCESS_GRANT_REVOCATION,
  DaemonCapability.FILE_DOWNLOAD_TICKET_STATUS,
];
const LEGACY_FLYSHOP_CAPABILITIES = [
  DaemonCapability.BASE,
  DaemonCapability.FLYSHOP_PACKAGES,
  DaemonCapability.FLYSHOP_BRAND,
];
const COMPAT_CAPABILITIES = [DaemonCapability.BASE];

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  __fly_exp_0 = DaemonCapability;
  __fly_exp_1 = FLYSHOP_BRAND_ID;
  __fly_exp_2 = FLYSHOP_CAPABILITIES;
  __fly_exp_3 = LEGACY_FLYSHOP_CAPABILITIES;
  __fly_exp_4 = COMPAT_CAPABILITIES;
}
const __fly_api = {
  DaemonCapability: __fly_exp_0,
  FLYSHOP_BRAND_ID: __fly_exp_1,
  FLYSHOP_CAPABILITIES: __fly_exp_2,
  LEGACY_FLYSHOP_CAPABILITIES: __fly_exp_3,
  COMPAT_CAPABILITIES: __fly_exp_4,
};
export default __fly_api;
