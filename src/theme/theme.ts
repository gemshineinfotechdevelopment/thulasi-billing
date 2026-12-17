import { createTheme } from '@mui/material/styles';

export const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#2F6B3B', // Fresh Pista Green
      light: '#E8F3E5',
      dark: '#1F4E29',
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: '#B45309', // Festive Saffron / Gold
      light: '#FEF3C7',
      dark: '#92400E',
      contrastText: '#FFFFFF',
    },
    info: {
      main: '#3F8851',
      light: '#E3F0DF',
      dark: '#1F4E29',
      contrastText: '#FFFFFF',
    },
    success: {
      main: '#15803D',
      light: '#DCFCE7',
      dark: '#166534',
      contrastText: '#FFFFFF',
    },
    text: {
      primary: '#1C1917',
      secondary: '#57534E',
    },
    background: {
      default: '#F3F8F1', // Warm Festive Ivory
      paper: '#FFFFFF',
    },
    divider: '#C7DEC0',
  },
  typography: {
    fontFamily: '"Plus Jakarta Sans", "Segoe UI", Tahoma, Geneva, Verdana, sans-serif',
    h1: {
      fontSize: '24px',
      fontWeight: 800,
      color: '#1C1917',
      letterSpacing: '-0.015em',
    },
    h2: {
      fontSize: '20px',
      fontWeight: 700,
      color: '#1C1917',
      letterSpacing: '-0.01em',
    },
    h3: {
      fontSize: '16px',
      fontWeight: 700,
      color: '#1C1917',
    },
    subtitle1: {
      fontSize: '13.5px',
      fontWeight: 600,
      color: '#1C1917',
    },
    body1: {
      fontSize: '13px',
      fontWeight: 500,
      color: '#1C1917',
    },
    body2: {
      fontSize: '12px',
      fontWeight: 500,
      color: '#57534E',
    },
    button: {
      fontWeight: 700,
      textTransform: 'none',
      fontSize: '13px',
    },
  },
  shape: {
    borderRadius: 10,
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 700,
          borderRadius: '8px',
          boxShadow: 'none',
          transition: 'all 0.18s ease',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: '12px',
          border: '1px solid #E2D8C5',
          boxShadow: '0 20px 45px rgba(47, 107, 59, 0.14)',
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        head: {
          fontWeight: 800,
          fontSize: '12px',
          color: '#1B4324',
          backgroundColor: '#E3F0DF',
          borderBottom: '1px solid #C2DAB9',
          borderRight: '1px solid #D7E9D1',
          padding: '8px 10px',
        },
        body: {
          fontSize: '12.5px',
          fontWeight: 500,
          color: '#1C1917',
          borderBottom: '1px solid #EFE9DD',
          borderRight: '1px solid #F6F1E7',
          padding: '7px 10px',
        },
      },
    },
  },
});
