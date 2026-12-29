# Customer support hours

Roamora accepts support tickets at any time. The account support panel can also
show staffed hours and whether the team is currently open when all four settings
below are configured on the server:

```env
SUPPORT_TIMEZONE=Europe/Lisbon
SUPPORT_OPEN_DAYS=1,2,3,4,5
SUPPORT_OPEN_TIME=09:00
SUPPORT_CLOSE_TIME=17:00
```

Weekdays use ISO numbering (Monday 1 through Sunday 7). Times use 24-hour local
time in `SUPPORT_TIMEZONE`. The example schedule is illustrative; set it to the
team's actual coverage before publishing it to travelers. If the settings are
missing or invalid, the support page says staffed response hours have not been
published. Ticket intake remains available.
