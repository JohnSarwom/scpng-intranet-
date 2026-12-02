# Time & Attendance

The **Attendance** page at `/time-attendance` checks the browser’s public IPv4 address before enabling clock-in and clock-out. It compares the address returned by `api.ipify.org` with the approved office WAN addresses. A PC can be on the office LAN and still be blocked if its internet traffic uses a different public address.

The check runs when the page opens, when the browser reports that it is back online, and when staff select **Recheck Network**. The **Network rule** panel shows the approved addresses, the address returned by the lookup, and any lookup error. The lookup times out after eight seconds. Attendance actions require a successful match.

| Page status | IT check |
|---|---|
| Office IP address did not match | Compare **Detected IP** with the office firewall’s confirmed internet egress. Verify which uplink served the device before approving an address. |
| Unable to verify office network | Check DNS, HTTPS access to `api.ipify.org` and any browser or firewall policy blocking the lookup. Select **Recheck Network** after access is restored. |
| Office network configuration error | Check the build variable for empty entries, malformed addresses or CIDR ranges. |
| Office network verified | If an action is unavailable, check the current attendance record and any SharePoint error on the page. |

## Approved office WAN addresses

Set `VITE_ATTENDANCE_OFFICE_PUBLIC_IPS` in the frontend build environment to a comma-separated list of confirmed static public IPv4 addresses dedicated to approved SCPNG office egress. The list replaces the default `124.240.199.154` when set. Rebuild and deploy the frontend after changing this variable. The addresses are visible in the client bundle and the Network rule panel.

For a WAN failover or migration, verify each approved path from an affected office device and confirm that the public address represents only the intended office egress. If the new uplink uses a dynamic or shared address, route attendance traffic through a dedicated approved egress. Use the existing attendance correction procedure for affected records while the network issue is being resolved.

See the [Time & Attendance support guide](../time-attendance/15-maintenance-and-support.md) for clock and record troubleshooting.
