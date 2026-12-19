// Datele în formatul românesc (zz.ll.aaaa): conversii, calendarul (Pikaday, global), validarea și tastarea. Mutate din script.js (beta-85).

export function formatDateToRomanian(date) {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();
    return `${day}.${month}.${year}`;
}

export function parseRomanianDate(dateStr) {
    const [day, month, year] = dateStr.split('.');
    return `${year}-${month}-${day}`;
}

/** onPick(input): după alegerea din calendar (valoarea pusă prin cod nu declanșează evenimente). */
export function createDatePicker(input, button, onPick) {
    const picker = new Pikaday({
        field: input,
        trigger: button,
        format: 'DD.MM.YYYY',
        // fără moment.js Pikaday citește data cu Date.parse (lună.zi) și inversa 05.11 în 11.05
        parse: (str) => {
            const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec((str || '').trim());
            if (!m) return null;
            const d = new Date(+m[3], +m[2] - 1, +m[1]);
            // data imposibilă (31.02) nu se normalizează tacit; câmpul rămâne și e marcat invalid
            return (d.getMonth() === +m[2] - 1 && d.getDate() === +m[1]) ? d : null;
        },
        toString: (date) => formatDateToRomanian(date),
        i18n: {
            previousMonth: 'Luna anterioară',
            nextMonth: 'Luna următoare',
            months: ['Ianuarie', 'Februarie', 'Martie', 'Aprilie', 'Mai', 'Iunie', 'Iulie', 'August', 'Septembrie', 'Octombrie', 'Noiembrie', 'Decembrie'],
            weekdays: ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'],
            weekdaysShort: ['Dum', 'Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm']
        },
        firstDay: 1,
        onSelect: function(date) {
            input.value = formatDateToRomanian(date);
            validateDateInput(input);
            onPick?.(input);
        }
    });
    return picker;
}

export function validateDateInput(input) {
    const value = input.value;

    // Câmp gol = valid (regula "required" e tratată separat în validateForm).
    if (value === '') {
        input.classList.remove('invalid');
        return true;
    }

    const regex = /^(\d{2})\.(\d{2})\.(\d{4})$/;
    const match = value.match(regex);

    if (match) {
        const day = parseInt(match[1]);
        const month = parseInt(match[2]);
        const year = parseInt(match[3]);

        const date = new Date(year, month - 1, day);
        if (date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day) {
            input.classList.remove('invalid');
            return true;
        }
    }

    input.classList.add('invalid');
    return false;
}

export function restrictDateInput(input) {
    input.addEventListener('input', function(e) {
        let value = e.target.value;
        
        // Remove any non-digit characters except dots
        value = value.replace(/[^\d.]/g, '');
        
        // Auto-add dots after day and month
        if (value.length >= 2 && value.charAt(2) !== '.') {
            value = value.slice(0, 2) + '.' + value.slice(2);
        }
        if (value.length >= 5 && value.charAt(5) !== '.') {
            value = value.slice(0, 5) + '.' + value.slice(5);
        }
        
        // Restrict to exactly 10 characters (dd.mm.yyyy)
        value = value.slice(0, 10);
        
        e.target.value = value;
    });

    input.addEventListener('blur', function() {
        validateDateInput(input);
    });
}
