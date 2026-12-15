OPPOSITE = {'humidifier': 'dehumidifier', 'dehumidifier': 'humidifier'}


def target(humidity, thresholds):
    if humidity < thresholds['humidifyBelow']:
        return 'humidifier'
    if humidity > thresholds['dehumidifyAbove']:
        return 'dehumidifier'
    return None


def installed(devices):
    return any(d['furnitureId'] and d['type'] in OPPOSITE for d in devices)
