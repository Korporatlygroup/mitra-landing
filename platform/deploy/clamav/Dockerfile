# INOK malware scanner: the official ClamAV image (ships with a signature database) plus clamd limits.
# /init applies CLAMD_CONF_<Option> to clamd.conf, starts freshclam (updates on start, then FRESHCLAM_CHECKS a day) and clamd on 3310.
# The disk is ephemeral on Cloudflare: every cold start begins from this image's database, so rebuild it at least weekly
# (`docker pull clamav/clamav:1.5` before a deploy). The Worker refuses to scan with signatures older than 7 days.
FROM clamav/clamav:1.5

ENV FRESHCLAM_CHECKS=4 \
    CLAMD_CONF_StreamMaxLength=12M \
    CLAMD_CONF_MaxFileSize=25M \
    CLAMD_CONF_MaxScanSize=100M \
    CLAMD_CONF_MaxThreads=4 \
    CLAMD_CONF_ReadTimeout=60 \
    CLAMD_CONF_AlertEncrypted=yes \
    CLAMD_CONF_AlertExceedsMax=yes

EXPOSE 3310
